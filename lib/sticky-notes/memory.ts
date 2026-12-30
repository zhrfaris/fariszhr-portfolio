import { denyOperatorNotes } from "../../scripts/archive-preview/one/policy";
import { randomUUID } from "node:crypto";
import { overlaps } from "@/components/studio/sticky-notes/layout";
import type { PlacedNote } from "@/components/studio/sticky-notes/model";
import { allocate, rectangle, type Rectangle } from "./placement";
import { replay, submission, type NoteRepository, type Status } from "./repository";

class Grid {
  private cells = new Map<string, Rectangle[]>();

  private *keys(box: Rectangle) {
    const { x, y, halfWidth, halfHeight } = box;
    for (let i = Math.floor((x - halfWidth - 2) / 256); i <= (x + halfWidth + 2) / 256; i++) {
      for (let j = Math.floor((y - halfHeight - 2) / 256); j <= (y + halfHeight + 2) / 256; j++) {
        yield i + ":" + j;
      }
    }
  }

  add(box: Rectangle) {
    for (const key of this.keys(box)) {
      const cell = this.cells.get(key) ?? [];
      cell.push(box);
      this.cells.set(key, cell);
    }
  }

  occupied(box: Rectangle) {
    for (const key of this.keys(box)) {
      if (this.cells.get(key)?.some(other => overlaps(box, other))) return true;
    }
    return false;
  }
}

// One process, for isolated local review only. Reservations survive moderation.
export function memoryRepository(): NoteRepository {
  denyOperatorNotes();
  const rows = new Map<string, { note: PlacedNote; status: Status }>();
  const requests = new Map<string, string>();
  const grids = { desktop: new Grid(), mobile: new Grid() };
  let cursor = { desktop: 0, mobile: 0 };
  let tail = Promise.resolve();
  return {
    async visible(area) {
      denyOperatorNotes();
      const result: PlacedNote[] = [];
      for (const { note, status } of rows.values()) {
        if (status !== "visible") continue;
        if (area) {
          const { x, y, halfWidth, halfHeight } = rectangle(note[area.layout], area.layout);
          // Match the database footprint, including half the collision gap.
          if (x + halfWidth + 2 < area.left || x - halfWidth - 2 > area.right ||
              y + halfHeight + 2 < area.top || y - halfHeight - 2 > area.bottom) continue;
        }
        result.push(structuredClone(note));
      }
      return result;
    },
    async attach(key, input) {
      denyOperatorNotes();
      const data = submission(key, input);
      const task = tail.then(async () => {
        const previous = requests.get(key);
        if (previous) {
          const row = rows.get(previous)!;
          return replay(structuredClone(row.note), row.status, data);
        }
        const { desktop, mobile, next } = await allocate(data, cursor, (layout, box) => grids[layout].occupied(box));
        const note = { ...data, id: randomUUID(), desktop, mobile };
        grids.desktop.add(rectangle(desktop, "desktop"));
        grids.mobile.add(rectangle(mobile, "mobile"));
        rows.set(note.id, { note, status: "visible" });
        requests.set(key, note.id);
        cursor = next;
        return { note: structuredClone(note), created: true };
      });
      tail = task.then(() => undefined, () => undefined);
      return task;
    },
    async moderate(id, status) {
      denyOperatorNotes();
      const row = rows.get(id);
      if (!row || row.status === "deleted") return false;
      row.status = status;
      if (status === "deleted") row.note.message = row.note.name = "";
      return true;
    },
  };
}
