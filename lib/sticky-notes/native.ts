import "server-only";
import { checkLink, nativeRequire } from "./link";

type Parameter = string | number | boolean;
type Mode = "read only" | "isolation level read committed";
export type Query = <Rows extends object[] = Record<string, unknown>[]>(
  strings: TemplateStringsArray, ...args: Parameter[]
) => PromiseLike<Rows>;

export interface Transactions {
  begin<T>(mode: Mode, body: (tx: Query) => Promise<T>): Promise<T>;
}

interface Client {
  connect(params: string, done: (error?: Error) => void): void;
  query(sql: string, args: string[], done: (error: NodeJS.ErrnoException | null, rows: object[]) => void): void;
  on(event: "error", handler: () => void): void;
  getTransactionStatus(): "I" | "T" | "E" | null;
  end(): void;
}

const failed = () => new Error("Database transport unavailable");

class Session {
  readonly born = Date.now();
  private lost = false;
  private closed = false;
  private pending?: () => void;
  private readonly client: Client;

  constructor(ClientClass: new () => Client) {
    this.client = new ClientClass();
    this.client.on("error", () => {
      this.lost = true;
      this.pending?.();
      queueMicrotask(() => this.close());
    });
  }

  async connect(params: string) {
    // libpq owns its async worker until this callback, including on failure.
    await new Promise<void>((resolve, reject) =>
      this.client.connect(params, err => err ? reject(failed()) : resolve()));
  }

  status() {
    return this.closed || this.lost || this.pending ? null : this.client.getTransactionStatus();
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.pending?.();
    this.client.end();
  }

  async run(text: string, values: string[] = []): Promise<object[]> {
    if (this.lost || this.closed || this.pending) throw failed();
    try {
      return await new Promise<object[]>((resolve, reject) => {
        this.pending = () => reject(failed());
        this.client.query(text, values, (error, rows) => {
          if (!error) return resolve(rows);
          if (!error.code || !/^[A-Z0-9]{5}$/.test(error.code)) this.lost = true;
          reject(Object.assign(failed(), {code: this.lost ? undefined : error.code}));
        });
      });
    } finally {
      this.pending = undefined;
    }
  }
}

// A server-internal factory. Only a trusted configuration builder supplies params.
// One session per lease. No transparent replay, including ambiguous COMMIT failures.
export function nativePool(params: string) {
  checkLink();
  const ClientClass: new () => Client = nativeRequire()("./client.cjs");
  const idle = new Map<Session, NodeJS.Timeout>();
  const queue = new Set<() => void>();
  let used = 0, ended = false;

  function giveBack(session?: Session) {
    if (session && !ended && session.status() === "I" && Date.now() - session.born < 240_000) {
      idle.set(session, setTimeout(() => {
        idle.delete(session);
        session.close();
      }, 10_000).unref());
    } else session?.close();
    const next = queue.values().next().value;
    if (next) next();
    else used--;
  }

  async function acquire() {
    if (ended || queue.size >= 32) throw failed();
    if (used < 2) used++;
    else await new Promise<void>((resolve, reject) => {
      const resume = () => {
        clearTimeout(timer);
        queue.delete(resume);
        resolve();
      };
      const timer = setTimeout(() => { queue.delete(resume); reject(failed()); }, 5000);
      queue.add(resume);
    });
    let session: Session | undefined;
    try {
      if (ended) throw failed();
      for (const [saved, timer] of idle) {
        idle.delete(saved);
        clearTimeout(timer);
        if (saved.status() === "I" && Date.now() - saved.born < 240_000) return saved;
        saved.close();
      }
      session = new Session(ClientClass);
      await session.connect(params);
      return session;
    } catch {
      session?.close();
      giveBack();
      throw failed();
    }
  }

  return {
    async begin<T>(mode: Mode, body: (tx: Query) => Promise<T>): Promise<T> {
      const start = mode === "read only" ? "BEGIN READ ONLY" :
        mode === "isolation level read committed" ? "BEGIN ISOLATION LEVEL READ COMMITTED" : null;
      if (!start) throw failed();
      const session = await acquire();
      const deadline = setTimeout(() => session.close(), 15_000);
      let active = true;
      const tx: Query = <Rows extends object[]>(parts: TemplateStringsArray, ...args: Parameter[]) => {
        if (!active || parts.length !== args.length + 1 || !parts.raw) throw failed();
        const values = args.map(value => {
          if ((typeof value === "string" && !value.includes("\0")) ||
              typeof value === "boolean" || Number.isFinite(value)) return String(value);
          throw failed();
        });
        const text = parts.reduce((sql, part, i) => sql + "$" + i + part);
        return session.run(text, values) as Promise<Rows>;
      };
      let clean = false;
      try {
        await session.run(start);
        const result = await body(tx);
        active = false;
        if (session.status() !== "T") throw failed();
        await session.run("COMMIT");
        if (session.status() !== "I") throw failed();
        clean = true;
        return result;
      } catch (error) {
        active = false;
        if (["T", "E"].includes(session.status() ?? "")) {
          try {
            await session.run("ROLLBACK");
            clean = session.status() === "I";
          } catch { /* discard */ }
        }
        throw error;
      } finally {
        clearTimeout(deadline);
        if (!clean) session.close();
        giveBack(clean ? session : undefined);
      }
    },
    end() {
      ended = true;
      for (const [session, timer] of idle) {
        clearTimeout(timer);
        session.close();
      }
      idle.clear();
    },
  };
}
