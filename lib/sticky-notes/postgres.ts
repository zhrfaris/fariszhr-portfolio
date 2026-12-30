import "server-only";
import type { Transactions } from "./native";
import type { PlacedNote } from "@/components/studio/sticky-notes/model";
import { verify } from "./session";
import type { Target } from "./config";
import type { Area } from "@/components/studio/sticky-notes/viewport";
import { allocate } from "./placement";
import { NoteError, replay, submission, SubmissionLimit, type NoteRepository } from "./repository";

type Row = {
  id: string; message: string; name: string;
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

export function postgresRepository(sql: Transactions, target: Target) {
  return {
    // Fixed diagnostic window. No note fields or counts cross the database boundary.
    async proveWindow() {
      await sql.begin("read only", async tx => {
        await verify(tx, target);
        const [row] = await tx`SELECT current_setting('transaction_read_only') = 'on'
          AND count(*) >= 0 AS ok FROM sticky_notes.in_window(false, box(point(0,0),point(1440,900)))`;
        if (row?.ok !== true) throw Error("Unverified read");
      });
    },
    async visible(area: Area) {
      return sql.begin("read only", async tx => {
        await verify(tx, target);
        const rows = await tx<Row[]>`SELECT * FROM sticky_notes.in_window(${area.layout === "mobile"},
          box(point(${area.left},${area.top}), point(${area.right},${area.bottom})))`;
        return rows.map(placed);
      });
    },
    async attach(key, input, sender) {
      const data = submission(key, input);
      return sql.begin("isolation level read committed", async tx => {
        await verify(tx, target);
        // A separate statement after acquiring the lock sees the winning
        // commit even if this transaction began before the other writer.
        const [state] = await tx<{desktop_next:number; mobile_next:number}[]>`SELECT * FROM sticky_notes.lock_hall()`;
        const [prior] = await tx<Row[]>`SELECT * FROM sticky_notes.replay(${key})`;
        if (prior) {
          if (!prior.id) throw new NoteError("unavailable");
          return replay(placed(prior), "visible", data);
        }
        const { desktop: d, mobile: m, next } = await allocate(data,
          { desktop: state.desktop_next, mobile: state.mobile_next },
          async (layout, box) => {
            const dx = box.halfWidth + 2, dy = box.halfHeight + 2;
            const [row] = await tx<{busy:boolean}[]>`SELECT sticky_notes.occupied(${layout === "mobile"},
              box(point(${box.x - dx}, ${box.y - dy}), point(${box.x + dx}, ${box.y + dy}))) AS busy`;
            return row.busy;
          });
        const [result] = await tx<{wait_seconds:number; duplicate:boolean; note_id:string | null}[]>`SELECT * FROM sticky_notes.publish(
          ${key}, ${data.message}, ${data.name}, ${sender.tag}, ${sender.fingerprint(data.message)},
          ${sender.network[0]}, ${sender.network[1]}, ${d.x}, ${d.y}, ${d.angle}, ${d.height},
          ${m.x}, ${m.y}, ${m.angle}, ${m.height}, ${next.desktop}, ${next.mobile})`;
        if (result.wait_seconds > 0) throw new SubmissionLimit(result.wait_seconds, result.duplicate);
        if (!result.note_id) throw new NoteError("unavailable");
        return { note: { id: result.note_id as string, ...data, desktop: d, mobile: m }, created: true };
      });
    },
  } satisfies Pick<NoteRepository, "attach"> & {proveWindow(): Promise<void>; visible(area: Area): Promise<PlacedNote[]>};
}
