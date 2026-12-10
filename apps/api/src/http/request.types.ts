import type { FastifyRequest } from 'fastify';
import type { RequestActor, RequestClient } from '../common/request-context.ts';

export interface ApiRequest extends FastifyRequest {
  actor?: RequestActor | null;
  client?: RequestClient | null;
}
