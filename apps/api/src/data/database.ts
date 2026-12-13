import type { Database, Db } from '@chula-marketplace/db';
import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';
import type { Logger } from 'pino';
import type { Config } from '../common/config.ts';
import { DB } from '../common/tokens.ts';

export type DatabaseRole = 'api' | 'owner';

export function createDatabase(config: Config, role: DatabaseRole, logger?: Logger): Db {
  const connectionString = role === 'owner' ? config.DATABASE_URL_OWNER : config.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      role === 'owner'
        ? 'DATABASE_URL_OWNER is required for owner-role jobs'
        : 'DATABASE_URL is required',
    );
  }
  const queryTimeoutMs = role === 'owner' ? 120_000 : 15_000;
  const pool = new pg.Pool({
    connectionString,
    max: role === 'owner' ? 5 : 20,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    statement_timeout: queryTimeoutMs,
    query_timeout: queryTimeoutMs,
    idle_in_transaction_session_timeout: 30_000,
  });
  pool.on('error', (err) => {
    logger?.error(
      { err: err instanceof Error ? err.message : String(err), role },
      'Unexpected idle Postgres pool client error',
    );
  });
  return new Kysely<Database>({
    dialect: new PostgresDialect({ pool }),
  });
}

@Injectable()
export class DatabaseLifecycle implements OnModuleDestroy {
  constructor(@Inject(DB) private readonly db: Db) {}

  async onModuleDestroy(): Promise<void> {
    await this.db.destroy();
  }
}
