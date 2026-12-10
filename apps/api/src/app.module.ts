import { Module } from '@nestjs/common';
import { CommonModule } from './common/common.module.ts';
import { HttpModule } from './http/http.module.ts';

@Module({
  imports: [CommonModule, HttpModule],
})
export class AppModule {}
