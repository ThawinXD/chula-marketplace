import type { Announcement } from '@chula-marketplace/shared';
import { Controller, Get, Header } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AnnouncementsService } from '../../services/announcements.service.ts';
import { Auth } from '../decorators.ts';

@ApiTags('Announcements')
@Controller('announcements')
export class AnnouncementsController {
  constructor(private readonly announcementsService: AnnouncementsService) {}

  @Get('current')
  @Auth('public')
  @Header('Content-Type', 'application/json; charset=utf-8')
  @ApiOperation({ summary: 'Currently live site announcement, or null' })
  async getCurrent(): Promise<Announcement | string> {
    const current = await this.announcementsService.getCurrent();
    // Fastify sends an empty body for raw `null`, so return literal JSON "null" when none is live.
    return current ?? 'null';
  }
}
