// Generates src/schema.ts, the Kysely table types, from the migrations. It starts a fresh Postgres 17
// container, applies every migration, and runs kysely-codegen against it, so the types never depend
// on the state of anyone's local database.
//   pnpm db:types            write src/schema.ts
//   pnpm db:types --verify   fail if src/schema.ts doesn't match the migrations (CI runs this)
import path from 'node:path';
import {
  generate,
  GenericExpressionNode,
  getDialect,
  IdentifierNode,
  Logger,
  UnionExpressionNode,
} from 'kysely-codegen';
import { startDatabase } from '../tests/helpers/db.ts';

const SHARED = '@chula-marketplace/shared';

// AST helpers so kysely-codegen collects imports directly without invoking its TS-5 string parser.
const id = (name: string) => new IdentifierNode(name);
const gen = (name: string) => new GenericExpressionNode('Generated', [id(name)]);
const nullable = (name: string) => new UnionExpressionNode([id(name), id('null')]);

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
    typeOnlyImports: true,
    customImports: {
      ActorType: SHARED,
      AnnouncementTone: SHARED,
      ConsentRecordType: SHARED,
      ConsentType: SHARED,
      ContactLinks: SHARED,
      ItemStatus: SHARED,
      LegalHoldReason: SHARED,
      NotificationKind: SHARED,
      OutboxTopic: SHARED,
      Phase: SHARED,
      PurgeStatus: SHARED,
      RemovalReason: SHARED,
      ReportReason: SHARED,
      ReportStatus: SHARED,
      TakedownChannel: SHARED,
      TakedownGrounds: SHARED,
      TakedownRejectReason: SHARED,
      TakedownRequester: SHARED,
      TakedownStatus: SHARED,
      UserRole: SHARED,
      UserStatus: SHARED,
    },
    overrides: {
      columns: {
        'access_logs.actor_type': id('ActorType'),
        'announcements.tone': id('AnnouncementTone'),
        'item_images.purge_status': gen('PurgeStatus'),
        'item_phases.phase': nullable('Phase'),
        'item_phases.status': nullable('ItemStatus'),
        'items.contact_links': nullable('ContactLinks'),
        'items.legal_hold_reason': nullable('LegalHoldReason'),
        'items.removal_reason': nullable('RemovalReason'),
        'items.status': gen('ItemStatus'),
        'notifications.kind': id('NotificationKind'),
        'outbox.topic': id('OutboxTopic'),
        'reports.reason': id('ReportReason'),
        'reports.status': gen('ReportStatus'),
        'takedown_requests.channel': id('TakedownChannel'),
        'takedown_requests.grounds': id('TakedownGrounds'),
        'takedown_requests.reject_reason': nullable('TakedownRejectReason'),
        'takedown_requests.requester': id('TakedownRequester'),
        'takedown_requests.status': gen('TakedownStatus'),
        'user_avatars.purge_status': gen('PurgeStatus'),
        'user_consents.consent_type': id('ConsentType'),
        'user_consents.record_type': id('ConsentRecordType'),
        'users.banned_reason': nullable('ReportReason'),
        'users.default_contact_links': nullable('ContactLinks'),
        'users.role': gen('UserRole'),
        'users.status': gen('UserStatus'),
      },
    },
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
