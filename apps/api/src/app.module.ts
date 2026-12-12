import { Module } from '@nestjs/common';
import { CommonModule } from './common/common.module.ts';
import { HttpModule } from './http/http.module.ts';
import { WorkerModule } from './worker/worker.module.ts';

@Module({
  imports: [CommonModule, HttpModule, WorkerModule],
})
export class AppModule {}
