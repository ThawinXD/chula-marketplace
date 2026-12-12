import {
  BrowseQuerySchema,
  EditRequestSchema,
  EndItemRequestSchema,
  IdParamsSchema,
  PublishRequestSchema,
  type BrowseQuery,
  type BrowseResponse,
  type EditRequest,
  type EndItemRequest,
  type IdParams,
  type ItemDetail,
  type PublishRequest,
  type SellerItem,
} from '@chula-marketplace/shared';
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { RequestContext } from '../../common/request-context.ts';
import { ItemsService } from '../../services/items.service.ts';
import { SearchService } from '../../services/search.service.ts';
import { Auth, Ctx, RateBucket } from '../decorators.ts';
import { ApiZodQuery, zodOpenApi } from '../swagger.ts';
import { zod } from '../zod.pipe.ts';

@ApiTags('Items')
@Controller('items')
export class ItemsController {
  constructor(
    private readonly itemsService: ItemsService,
    private readonly searchService: SearchService,
  ) {}

  @Get()
  @Auth('public')
  @RateBucket('search')
  @ApiOperation({ summary: 'Browse and search live listings (Meilisearch with Postgres fallback)' })
  @ApiZodQuery(BrowseQuerySchema, {
    q: 'Search query text (max 100 chars; required when purpose=SUGGESTION)',
    category: 'Category slug from GET /v1/meta',
    dorm: 'Dorm building slug from GET /v1/meta',
    tags: 'Comma-separated tag names (e.g. free,urgent)',
    minPrice: 'Minimum price in THB',
    maxPrice: 'Maximum price in THB',
    sort: 'Sort order (defaults to relevance when q is set, newest otherwise)',
    page: '1-based page number',
    limit: 'Items per page (1-48; max 4 when purpose=SUGGESTION)',
    purpose: 'SEARCH (default) or SUGGESTION (skips analytics)',
  })
  browse(@Query(zod(BrowseQuerySchema)) query: BrowseQuery): Promise<BrowseResponse> {
    return this.searchService.browse(query);
  }

  @Get(':id')
  @Auth('public')
  @RateBucket('detail')
  @ApiOperation({ summary: 'Public listing detail without contact links (404 unless LIVE)' })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  getPublicDetail(@Param(zod(IdParamsSchema)) { id }: IdParams): Promise<ItemDetail> {
    return this.itemsService.getPublicDetail(id);
  }

  @Post(':id/views')
  @HttpCode(204)
  @Auth('public')
  @ApiOperation({ summary: 'Record a listing view (deduplicated per client IP per item per day)' })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  recordView(
    @Ctx() ctx: RequestContext,
    @Param(zod(IdParamsSchema)) { id }: IdParams,
  ): Promise<void> {
    return this.itemsService.recordView(ctx, id);
  }

  @Post()
  @HttpCode(201)
  @Auth('user')
  @RateBucket('publish')
  @ApiSecurity('session')
  @ApiOperation({ summary: 'Publish a new listing from uploaded photos' })
  @ApiBody({ schema: zodOpenApi(PublishRequestSchema) })
  publish(
    @Ctx() ctx: RequestContext,
    @Body(zod(PublishRequestSchema)) body: PublishRequest,
  ): Promise<SellerItem> {
    return this.itemsService.publish(ctx, body);
  }

  @Patch(':id')
  @Auth('user')
  @RateBucket('edits')
  @ApiSecurity('session')
  @ApiOperation({ summary: 'Edit a live listing (never changes expiresAt or publishedAt)' })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiBody({ schema: zodOpenApi(EditRequestSchema) })
  edit(
    @Ctx() ctx: RequestContext,
    @Param(zod(IdParamsSchema)) { id }: IdParams,
    @Body(zod(EditRequestSchema)) body: EditRequest,
  ): Promise<SellerItem> {
    return this.itemsService.edit(ctx, id, body);
  }

  @Post(':id/renew')
  @HttpCode(200)
  @Auth('user')
  @RateBucket('publish')
  @ApiSecurity('session')
  @ApiOperation({ summary: 'Renew an expired listing during its 72-hour grace window' })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  renew(
    @Ctx() ctx: RequestContext,
    @Param(zod(IdParamsSchema)) { id }: IdParams,
  ): Promise<{ expiresAt: string }> {
    return this.itemsService.renew(ctx, id);
  }

  @Post(':id/end')
  @HttpCode(200)
  @Auth('user')
  @ApiSecurity('session')
  @ApiOperation({ summary: 'Mark a listing as SOLD or REMOVED and purge its photos' })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiBody({ schema: zodOpenApi(EndItemRequestSchema) })
  async end(
    @Ctx() ctx: RequestContext,
    @Param(zod(IdParamsSchema)) { id }: IdParams,
    @Body(zod(EndItemRequestSchema)) { outcome }: EndItemRequest,
  ): Promise<{ ok: true }> {
    await this.itemsService.end(ctx, id, outcome);
    return { ok: true };
  }
}
