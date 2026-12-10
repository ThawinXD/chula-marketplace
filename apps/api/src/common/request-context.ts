import type { UserRole } from '@chula-marketplace/shared';

export interface RequestActor {
  readonly userId: string;
  readonly role: UserRole;
  readonly sessionId: string;
  readonly sessionCreatedAt: Date;
  readonly isChulaVerified: boolean;
  readonly userCreatedAt: Date;
}

export interface RequestClient {
  readonly ip: string;
  readonly ua: string | null;
  readonly country: string | null;
}

/**
 * Plain request context passed from controllers/workers/jobs into services so the business layer
 * never sees Fastify or Nest request objects.
 */
export interface RequestContext {
  readonly requestId: string;
  readonly actor: RequestActor | null;
  readonly client: RequestClient | null;
}

export function systemContext(requestId = 'system'): RequestContext {
  return { requestId, actor: null, client: null };
}
