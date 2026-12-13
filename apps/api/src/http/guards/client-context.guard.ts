import { isIP } from 'node:net';
import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { ApiRequest } from '../request.types.ts';

function singleHeader(value: string | string[] | undefined): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (Array.isArray(value) && value.length > 0) {
    const trimmed = value[0]?.trim() ?? '';
    return trimmed.length > 0 ? trimmed : null;
  }
  return null;
}

/**
 * Step 3 of the request pipeline: extracts forwarded BFF client metadata.
 * Requests without a valid X-Client-IP are treated as server-initiated renders (client = null). Never rejects.
 */
@Injectable()
export class ClientContextGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<ApiRequest>();
    const ip = singleHeader(req.headers['x-client-ip']);
    if (!ip || isIP(ip) === 0) {
      req.client = null;
      return true;
    }

    req.client = {
      ip,
      ua: singleHeader(req.headers['x-client-ua']),
      country: singleHeader(req.headers['x-client-country']),
    };
    return true;
  }
}
