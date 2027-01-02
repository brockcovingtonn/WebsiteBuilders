import "server-only";
import path from "node:path";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;

const migrationsFolder = path.join(process.cwd(), "drizzle");

async function connect(): Promise<Db> {
  const url = process.env.DATABASE_URL;

  if (url) {
    const { Client, Pool } = await import("pg");
    const { drizzle } = await import("drizzle-orm/node-postgres");
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    // The lock belongs to one connection, which a connection pooler (Neon's
    // "-pooler" address) doesn't guarantee, so migrations connect directly.
    const direct = new Client({ connectionString: url.replace(/-pooler(?=\.[^/@]*neon\.tech)/, "") });
    direct.on("error", (e) => console.error("Database connection lost:", e.message));
    await direct.connect();
    try {
      // Two servers starting together must not run the same migration twice.
      await direct.query("select pg_advisory_lock(727001)");
      await migrate(drizzle(direct, { schema }), { migrationsFolder });
    } finally {
      // Closing the connection also releases the lock.
      await direct.end().catch(() => {});
    }
    const pool = new Pool({ connectionString: url, max: 10 });
    // Databases that sleep when idle drop open connections. The pool replaces them.
    pool.on("error", (e) => console.error("Database connection lost:", e.message));
    return drizzle(pool, { schema });
  }

  if (process.env.NODE_ENV === "production" && process.env.ALLOW_LOCAL_DB !== "1") {
    throw new Error("DATABASE_URL is required in production.");
  }

  // No database configured: use an embedded Postgres stored in ./.data
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const dir = process.env.LOCAL_DB_DIR ?? path.join(process.cwd(), ".data");
  const client = dir === "memory" ? new PGlite() : new PGlite(dir);
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder });
  return db as unknown as Db;
}

const holder = globalThis as unknown as { __db?: Promise<Db> };

export function getDb(): Promise<Db> {
  holder.__db ??= connect().catch((e) => {
    holder.__db = undefined;
    throw e;
  });
  return holder.__db;
}

export { schema };
