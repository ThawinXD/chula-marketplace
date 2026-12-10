// Types for querying this schema with Kysely. schema.ts is generated from the migrations by
// `pnpm db:types`; never edit it by hand.
import type { Kysely, Transaction } from 'kysely';
import type { DB } from './schema.ts';

/**
 * Every table and view, as the migrations define them. kysely-codegen names this interface `DB`;
 * it is re-exported as `Database` so the name doesn't clash with the API's `DB` injection token.
 */
export type Database = DB;

/** A Kysely instance for this schema. */
export type Db = Kysely<Database>;

/** A transaction on this schema, as services pass it to repositories. */
export type Tx = Transaction<Database>;

export type * from './schema.ts';
