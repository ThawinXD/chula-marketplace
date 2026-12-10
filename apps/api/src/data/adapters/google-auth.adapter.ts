import { Inject, Injectable } from '@nestjs/common';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { Config } from '../../common/config.ts';
import { CONFIG } from '../../common/tokens.ts';

const GOOGLE_JWKS_URL = new URL('https://www.googleapis.com/oauth2/v3/certs');
const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

export interface VerifiedGoogleClaims {
  readonly sub: string;
  readonly email?: string;
  readonly email_verified?: boolean;
  readonly name?: string;
  readonly given_name?: string;
  readonly family_name?: string;
  readonly picture?: string;
  readonly hd?: string;
  readonly nonce?: string;
}

/**
 * Verifies Google OAuth ID tokens directly against Google's remote JWKS,
 * so session creation never relies solely on the BFF's internal token.
 */
@Injectable()
export class GoogleAuthAdapter {
  private readonly jwks = createRemoteJWKSet(GOOGLE_JWKS_URL);

  constructor(@Inject(CONFIG) private readonly config: Config) {}

  async verifyIdToken(idToken: string): Promise<VerifiedGoogleClaims | null> {
    try {
      const { payload } = await jwtVerify(idToken, this.jwks, {
        issuer: GOOGLE_ISSUERS,
        audience: this.config.GOOGLE_CLIENT_ID,
        clockTolerance: 60,
      });
      if (typeof payload.sub !== 'string' || payload.sub.length === 0) {
        return null;
      }
      return {
        sub: payload.sub,
        email: typeof payload['email'] === 'string' ? payload['email'] : undefined,
        email_verified:
          typeof payload['email_verified'] === 'boolean' ? payload['email_verified'] : undefined,
        name: typeof payload['name'] === 'string' ? payload['name'] : undefined,
        given_name: typeof payload['given_name'] === 'string' ? payload['given_name'] : undefined,
        family_name: typeof payload['family_name'] === 'string' ? payload['family_name'] : undefined,
        picture: typeof payload['picture'] === 'string' ? payload['picture'] : undefined,
        hd: typeof payload['hd'] === 'string' ? payload['hd'] : undefined,
        nonce: typeof payload['nonce'] === 'string' ? payload['nonce'] : undefined,
      };
    } catch {
      return null;
    }
  }
}
