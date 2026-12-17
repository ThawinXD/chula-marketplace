import { EmailUnsubscribeRequestSchema, type EmailUnsubscribeRequest } from '@chula-marketplace/shared';
import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { EmailPreferencesService } from '../../services/email-preferences.service.ts';
import { Auth, RateBucket } from '../decorators.ts';
import { zodOpenApi } from '../swagger.ts';
import { zod } from '../zod.pipe.ts';

@ApiTags('Email')
@Controller('email')
export class EmailController {
  constructor(private readonly emailPreferencesService: EmailPreferencesService) {}

  @Post('unsubscribe')
  @HttpCode(204)
  @Auth('public')
  @RateBucket('unsubscribe')
  @ApiOperation({
    summary: 'Turn one category of email off with the signed link from an email (no session; 403 for a wrong token)',
  })
  @ApiBody({ schema: zodOpenApi(EmailUnsubscribeRequestSchema) })
  unsubscribe(@Body(zod(EmailUnsubscribeRequestSchema)) body: EmailUnsubscribeRequest): Promise<void> {
    return this.emailPreferencesService.unsubscribe(body);
  }
}
