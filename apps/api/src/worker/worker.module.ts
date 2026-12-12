import { Module } from '@nestjs/common';
import { ServicesModule } from '../services/services.module.ts';
import { OutboxLoop } from './outbox.loop.ts';
import { PurgeLoop } from './purge.loop.ts';

/**
 * Presentation layer worker module. Imports only ServicesModule, never DataModule.
 */
@Module({
  imports: [ServicesModule.forRoot({ databaseRole: 'api' })],
  providers: [OutboxLoop, PurgeLoop],
})
export class WorkerModule {}
