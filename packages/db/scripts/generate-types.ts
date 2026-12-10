// Generates src/schema.ts, the Kysely table types, from the migrations. It starts a fresh Postgres 17
// container, applies every migration, and runs kysely-codegen against it, so the types never depend
// on the state of anyone's local database.
//   pnpm db:types            write src/schema.ts
//   pnpm db:types --verify   fail if src/schema.ts doesn't match the migrations (CI runs this)
import path from 'node:path';
import { generate, getDialect, Logger } from 'kysely-codegen';
import { startDatabase } from '../tests/helpers/db.ts';

const args = process.argv.slice(2);
const unknown = args.filter((arg) => arg !== '--verify');
if (unknown.length > 0) {
  console.error(`Unknown option ${unknown.join(' ')}. The only option is --verify.`);
  process.exit(2);
}

// Partitions are left out, so the monthly access_logs_YYYYMM partitions that the nightly job adds
// and drops don't change the output (and fail --verify) from one month to the next.
const dialect = getDialect('postgres', { partitions: false });

const db = await startDatabase();
const connection = await dialect.introspector.connect({ connectionString: db.url, dialect });
try {
  await generate({
    db: connection,
    dialect,
    outFile: path.resolve(import.meta.dirname, '..', 'src', 'schema.ts'),
    excludePattern: 'public.schema_migrations', // dbmate's own table
    partitions: false,
    logger: new Logger(),
    verify: args.includes('--verify'),
  });
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(
    message.includes('not up-to-date')
      ? 'src/schema.ts does not match the migrations (diff above). Run `pnpm db:types` and commit the result.'
      : message,
  );
  process.exitCode = 1;
} finally {
  // Close the connection before stopping the container, also when --verify fails.
  await connection.destroy();
  await db.container.stop();
}
