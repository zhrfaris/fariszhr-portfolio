// Shared by server-only Next handlers and the isolated Node worker.
import { checkLink, nativeRequire } from "./link";

// Notes also runs on postgres.js locally. Its tagged template accepts the shared
// scalar subset. Archive uses the full native parameter set on every transport.
type Scalar = string | number | boolean;
type Parameter = Scalar | bigint | Buffer | Date | null;
type Field = { name: string; dataTypeID: number };

function encode(value: Parameter) {
  if (value === null) return null;
  if (Buffer.isBuffer(value)) return "\\x" + value.toString("hex");
  if (value instanceof Date && Number.isFinite(value.getTime())) return value.toISOString();
  if ((typeof value === "string" && !value.includes("\0")) || typeof value === "boolean" ||
      typeof value === "bigint" || (typeof value === "number" && Number.isFinite(value) &&
      (!Number.isInteger(value) || Number.isSafeInteger(value)))) return String(value);
  throw failed();
}

// Decode outside the native socket reader. Keep SQL NULL distinct from empty strings.
// Do not round bigint to a JS number. Callers must stringify JSON parameters explicitly.
function decode(rows: Record<string, unknown>[], fields: Field[]) {
  for (const {name, dataTypeID} of fields) {
    for (const row of rows) {
      const raw = row[name];
      if (typeof raw !== "string") continue;
      if (dataTypeID === 17) {
        if (!/^\\x(?:[a-f0-9]{2})*$/.test(raw)) throw failed();
        row[name] = Buffer.from(raw.slice(2), "hex");
      } else if (dataTypeID === 20) row[name] = BigInt(raw);
      else if (dataTypeID === 114 || dataTypeID === 3802) row[name] = JSON.parse(raw);
      else if (dataTypeID === 1184 || dataTypeID === 1114) {
        const date = new Date(dataTypeID === 1114 ? raw.replace(" ", "T") + "Z" : raw);
        if (!Number.isFinite(date.getTime())) throw failed();
        row[name] = date;
      }
    }
  }
  return rows;
}
type Mode = "read only" | "isolation level read committed";
export type Query<P extends Parameter = Scalar> = <Rows extends object[] = Record<string, unknown>[]>(
  strings: TemplateStringsArray, ...args: P[]
) => PromiseLike<Rows>;

export interface Transactions<P extends Parameter = Scalar> {
  begin<T>(mode: Mode, body: (tx: Query<P>) => Promise<T>): Promise<T>;
}

export type NativeQuery = Query<Parameter>;
export type NativeTransactions = Transactions<Parameter>;

interface Client {
  connect(params: string, done: (error?: Error) => void): void;
  query(sql: string, args: (string | null)[], done: (error: NodeJS.ErrnoException | null, rows: Record<string, unknown>[], result?: {fields: Field[]}) => void): void;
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

  async run(text: string, values: (string | null)[] = []): Promise<object[]> {
    if (this.lost || this.closed || this.pending) throw failed();
    try {
      return await new Promise<object[]>((resolve, reject) => {
        this.pending = () => reject(failed());
        this.client.query(text, values, (error, rows, result) => {
          if (!error) {
            try { return resolve(decode(rows, result?.fields ?? [])); }
            catch { return reject(failed()); }
          }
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
    async begin<T>(mode: Mode, body: (tx: NativeQuery) => Promise<T>): Promise<T> {
      const start = mode === "read only" ? "BEGIN READ ONLY" :
        mode === "isolation level read committed" ? "BEGIN ISOLATION LEVEL READ COMMITTED" : null;
      if (!start) throw failed();
      const session = await acquire();
      const deadline = setTimeout(() => session.close(), 15_000);
      let active = true;
      const tx: NativeQuery = <Rows extends object[]>(parts: TemplateStringsArray, ...args: Parameter[]) => {
        if (!active || parts.length !== args.length + 1 || !parts.raw) throw failed();
        const values = args.map(encode);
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
