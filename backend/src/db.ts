import 'dotenv/config';
import { mkdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import {
  createPool,
  type Pool,
  type PoolConnection,
  type PoolOptions,
  type ResultSetHeader,
  type RowDataPacket,
} from 'mysql2/promise';
import { DatabaseSync } from 'node:sqlite';

export type Params = (string | number | null)[];
export interface DB {
  all<T>(sql: string, params?: Params): Promise<T[]>;
  get<T>(sql: string, params?: Params): Promise<T | undefined>;
  run(sql: string, params?: Params): Promise<number>;
  transaction<T>(callback: (tx: DB) => Promise<T>): Promise<T>;
  close(): Promise<void>;
  dialect: 'sqlite' | 'mysql';
}
class Mutex {
  private tail: Promise<unknown> = Promise.resolve();
  async use<T>(fn: () => Promise<T> | T): Promise<T> {
    const previous = this.tail;
    let release!: () => void;
    this.tail = new Promise<void>((r) => {
      release = r;
    });
    await previous;
    try {
      return await fn();
    } finally {
      release();
    }
  }
}
class Sqlite implements DB {
  dialect = 'sqlite' as const;
  constructor(
    private connection: DatabaseSync,
    private mutex: Mutex,
    private inside = false,
  ) {}
  private async execute<T>(fn: () => T | Promise<T>): Promise<T> {
    return this.inside ? fn() : this.mutex.use(fn);
  }
  async all<T>(sql: string, params: Params = []): Promise<T[]> {
    return this.execute(() => this.connection.prepare(sql).all(...params) as T[]);
  }
  async get<T>(sql: string, params: Params = []): Promise<T | undefined> {
    return (await this.all<T>(sql, params))[0];
  }
  async run(sql: string, params: Params = []): Promise<number> {
    return this.execute(() => Number(this.connection.prepare(sql).run(...params).changes));
  }
  async transaction<T>(fn: (db: DB) => Promise<T>): Promise<T> {
    return this.execute(async () => {
      this.connection.exec('BEGIN IMMEDIATE');
      try {
        const result = await fn(new Sqlite(this.connection, this.mutex, true));
        this.connection.exec('COMMIT');
        return result;
      } catch (e) {
        this.connection.exec('ROLLBACK');
        throw e;
      }
    });
  }
  async close() {
    this.connection.close();
  }
}
class Mysql implements DB {
  dialect = 'mysql' as const;
  constructor(
    private connection: Pool | PoolConnection,
    private pool: Pool,
  ) {}
  async all<T>(sql: string, params: Params = []): Promise<T[]> {
    const [rows] = await this.connection.execute<RowDataPacket[]>(sql, params);
    return rows as T[];
  }
  async get<T>(sql: string, params: Params = []): Promise<T | undefined> {
    return (await this.all<T>(sql, params))[0];
  }
  async run(sql: string, params: Params = []): Promise<number> {
    const [result] = await this.connection.execute<ResultSetHeader>(sql, params);
    return result.affectedRows;
  }
  async transaction<T>(fn: (db: DB) => Promise<T>): Promise<T> {
    const conn = await this.pool.getConnection();
    await conn.beginTransaction();
    try {
      const result = await fn(new Mysql(conn, this.pool));
      await conn.commit();
      return result;
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
  }
  async close() {
    await this.pool.end();
  }
}
export async function connectDB(
  path?: string,
  trustedMysqlPublicKey?: PoolOptions['serverPublicKey'],
): Promise<DB> {
  if (path !== undefined || process.env.DB_DRIVER !== 'mysql') {
    if (process.env.NODE_ENV === 'production' && path === undefined)
      throw new Error('Production : DB_DRIVER=mysql est obligatoire.');
    const filename = path ?? process.env.SQLITE_PATH ?? '.data/atable.sqlite';
    if (filename !== ':memory:') await mkdir(dirname(resolve(filename)), { recursive: true });
    const conn = new DatabaseSync(filename);
    conn.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
    return new Sqlite(conn, new Mutex());
  }
  for (const name of ['DB_HOST', 'DB_NAME', 'DB_USER', 'DB_PASSWORD'])
    if (!process.env[name]) throw new Error(`Variable manquante : ${name}`);
  const pool = createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT ?? 3306),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    // Pin an explicitly trusted RSA key when using MySQL SHA-2 authentication.
    // Automatic public-key retrieval remains disabled by the driver.
    serverPublicKey: trustedMysqlPublicKey,
    connectionLimit: 4,
    charset: 'utf8mb4',
    supportBigNumbers: true,
    bigNumberStrings: false,
    decimalNumbers: true,
  });
  return new Mysql(pool, pool);
}
export async function migrate(db: DB) {
  const sql = await readFile(
    resolve('database/migrations', `001_initial.${db.dialect}.sql`),
    'utf8',
  );
  // DDL MySQL commits implicitly. Every CREATE is replayable after an interrupted migration.
  for (const statement of sql
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean))
    await db.run(statement);
  if (!(await db.get('SELECT id FROM schema_migrations WHERE id = ?', ['001'])))
    await db.run('INSERT INTO schema_migrations (id, applied_at) VALUES (?,?)', [
      '001',
      new Date().toISOString(),
    ]);
}
