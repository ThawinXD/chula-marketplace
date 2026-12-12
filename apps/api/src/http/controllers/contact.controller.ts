import {
  IdParamsSchema,
  type ContactReveal,
  type ContactState,
  type IdParams,
} from '@chula-marketplace/shared';
import { Controller, Get, Header, Param } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { RequestContext } from '../../common/request-context.ts';
import { ContactService } from '../../services/contact.service.ts';
import { Auth, Ctx, RateBucket } from '../decorators.ts';
import { zod } from '../zod.pipe.ts';

@ApiTags('Contact')
@ApiSecurity('session')
@Controller('items')
export class ContactController {
  constructor(private readonly contactService: ContactService) {}

  @Get(':id/contact-state')
  @Auth('user')
  @RateBucket('detail')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Current contact-card state for the signed-in user (OWNER, REVEALED, or READY); never consumes a reveal point',
  })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  getContactState(
    @Ctx() ctx: RequestContext,
    @Param(zod(IdParamsSchema)) { id }: IdParams,
  ): Promise<ContactState> {
    return this.contactService.getState(ctx, id);
  }

  @Get(':id/contact')
  @Auth('user')
  @RateBucket('contact')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Reveal seller contact links (free for seller and 24-hour repeats; otherwise counts toward daily limit)',
  })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  revealContact(
    @Ctx() ctx: RequestContext,
    @Param(zod(IdParamsSchema)) { id }: IdParams,
  ): Promise<ContactReveal> {
    return this.contactService.reveal(ctx, id);
  }
}
