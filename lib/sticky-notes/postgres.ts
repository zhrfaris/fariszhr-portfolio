import { denyOperatorNotes } from "../../scripts/archive-preview/one/policy";
import "server-only";
import type { Sql, TransactionSql } from "postgres";
import type { PlacedNote } from "@/components/studio/sticky-notes/model";
import { allocate } from "./placement";
import { replay, submission, SubmissionLimit, type NoteRepository, type Status } from "./repository";

type Row = {
  id: string; message: string; name: string; status: Status;
  desktop_x: number; desktop_y: number; desktop_angle: number; desktop_height: number;
  mobile_x: number; mobile_y: number; mobile_angle: number; mobile_height: number;
};

function placed(r: Row): PlacedNote {
  return {
    id: r.id, message: r.message, name: r.name,
    desktop: { x: r.desktop_x, y: r.desktop_y, angle: r.desktop_angle, height: r.desktop_height },
    mobile: { x: r.mobile_x, y: r.mobile_y, angle: r.mobile_angle, height: r.mobile_height },
  };
}

// The caller owns the connection. No connection or migration at import/build time.
export function postgresRepository(sql: Sql, qaBranch?: string | ((tx:TransactionSql)=>Promise<void>)): NoteRepository {
  denyOperatorNotes();
  // Provision this role setting only after independently verifying the branch.
  // Check inside each transaction, since a pooled session can change.
  async function checkTarget(tx: TransactionSql, expected: NonNullable<typeof qaBranch>) {
    if (typeof expected === "function") return expected(tx);
    const [row] = await tx`SELECT current_database() = 'sticky_notes_qa'
      AND current_user = 'sticky_notes_qa' AND session_user = current_user
      AND current_setting('studio.qa_branch', true) = ${expected}
      AND NOT has_schema_privilege(current_user, 'sticky_notes', 'CREATE')
      AND NOT has_any_column_privilege(current_user, 'sticky_notes.notes', 'UPDATE')
      AND NOT has_table_privilege(current_user, 'sticky_notes.notes', 'DELETE, TRUNCATE') AS ok`;
    if (row?.ok !== true) throw Error("Unverified QA session");
  }
  const columns = sql`id, message, name, status, desktop_x, desktop_y, desktop_angle,
    desktop_height, mobile_x, mobile_y, mobile_angle, mobile_height`;
  return {
    async visible(area) {
      denyOperatorNotes();
      // The GiST exclusions already index both rotated footprints. Include
      // partially visible papers even when their centres are out of frame.
      const footprint = area?.layout === "mobile" ? sql`mobile_area` : sql`desktop_area`;
      const filter = area ? sql`AND ${footprint} &&
        box(point(${area.left}, ${area.top}), point(${area.right}, ${area.bottom}))` : sql``;
      const read = async (client: Sql | TransactionSql) => {
        const rows = await client<Row[]>`SELECT ${columns} FROM sticky_notes.notes
          WHERE status = 'visible' ${filter} ORDER BY created_at, id`;
        return rows.map(placed);
      };
      if (!qaBranch) return read(sql);
      return sql.begin("read only", async tx => {
        await checkTarget(tx, qaBranch);
        return read(tx);
      });
    },
    async attach(key, input, sender) {
      denyOperatorNotes();
      const data = submission(key, input);
      return sql.begin("isolation level read committed", async tx => {
        if (qaBranch) await checkTarget(tx, qaBranch);
        // Lock before checking the request key. This also serializes two
        // independent function instances arriving with the same request.
        const [state] = await tx`SELECT desktop_next, mobile_next FROM sticky_notes.allocator
          WHERE singleton FOR UPDATE`;
        const [prior] = await tx<Row[]>`SELECT ${columns} FROM sticky_notes.notes WHERE request_id = ${key}`;
        if (prior) return replay(placed(prior), prior.status, data);

        // Replays never reserve a second slot. Admission, both placements
        // and the note either commit together or are all rolled back.
        const [limit] = await tx<{ wait_seconds: number; duplicate: boolean }[]>`
          SELECT * FROM sticky_notes.reserve_submission(
            ${sender.tag}, ${sender.fingerprint(data.message)}, ${sender.network[0]}, ${sender.network[1]})`;
        if (limit.wait_seconds > 0) throw new SubmissionLimit(limit.wait_seconds, limit.duplicate);

        const { desktop: d, mobile: m, next } = await allocate(data,
          { desktop: state.desktop_next, mobile: state.mobile_next },
          async (layout, box) => {
            const col = layout === "mobile" ? tx`mobile_area` : tx`desktop_area`;
            const dx = box.halfWidth + 2, dy = box.halfHeight + 2;
            const rows = await tx`SELECT 1 FROM sticky_notes.notes WHERE ${col} &&
              box(point(${box.x - dx}, ${box.y - dy}), point(${box.x + dx}, ${box.y + dy})) LIMIT 1`;
            return rows.length !== 0;
          });
        const [row] = await tx<Row[]>`INSERT INTO sticky_notes.notes
          (request_id, message, name, desktop_x, desktop_y, desktop_angle, desktop_height,
           mobile_x, mobile_y, mobile_angle, mobile_height)
          VALUES (${key}, ${data.message}, ${data.name}, ${d.x}, ${d.y}, ${d.angle}, ${d.height},
            ${m.x}, ${m.y}, ${m.angle}, ${m.height}) RETURNING ${columns}`;
        await tx`UPDATE sticky_notes.allocator SET desktop_next = ${next.desktop},
          mobile_next = ${next.mobile} WHERE singleton`;
        return { note: placed(row), created: true };
      });
    },
    async moderate(id, status) {
      denyOperatorNotes();
      if (qaBranch) throw Error("Operator only");
      // A tombstone contains no visitor text. Keep both reservations and the
      // request key so an old retry cannot resurrect content or reuse a slot.
      const rows = status === "deleted"
        ? await sql`UPDATE sticky_notes.notes SET status = 'deleted', message = '', name = ''
            WHERE id = ${id} AND status <> 'deleted'`
        : await sql`UPDATE sticky_notes.notes SET status = ${status}
            WHERE id = ${id} AND status <> 'deleted'`;
      return rows.count === 1;
    },
  };
}
