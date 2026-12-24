export const ERROR_CODES = [
  'VALIDATION_FAILED',
  'UNAUTHENTICATED',
  'INTERNAL_AUTH_FAILED',
  'POLICY_ACK_REQUIRED',
  'ACCOUNT_BANNED',
  'CHULA_ACCOUNT_REQUIRED',
  'REAUTH_REQUIRED',
  'REAUTH_ACCOUNT_MISMATCH',
  'FORBIDDEN',
  'NOT_FOUND',
  'QUOTA_EXCEEDED',
  'RENEW_NOT_AVAILABLE',
  'RENEW_WINDOW_CLOSED',
  'INVALID_STATE',
  'ANNOUNCEMENT_OVERLAP',
  'ALREADY_REPORTED',
  'UPLOAD_LIMIT_REACHED',
  'IMAGE_INVALID',
  'EMAIL_CODE_INVALID',
  'EMAIL_CODE_EXPIRED',
  'RATE_LIMITED',
  'SEARCH_UNAVAILABLE',
  'INTERNAL',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export const ERROR_HTTP_STATUS: Readonly<Record<ErrorCode, number>> = {
  VALIDATION_FAILED: 400,
  UNAUTHENTICATED: 401,
  INTERNAL_AUTH_FAILED: 401,
  POLICY_ACK_REQUIRED: 403,
  ACCOUNT_BANNED: 403,
  CHULA_ACCOUNT_REQUIRED: 403,
  REAUTH_REQUIRED: 403,
  REAUTH_ACCOUNT_MISMATCH: 403,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  QUOTA_EXCEEDED: 409,
  RENEW_NOT_AVAILABLE: 409,
  RENEW_WINDOW_CLOSED: 409,
  INVALID_STATE: 409,
  ANNOUNCEMENT_OVERLAP: 409,
  ALREADY_REPORTED: 409,
  UPLOAD_LIMIT_REACHED: 409,
  IMAGE_INVALID: 422,
  EMAIL_CODE_INVALID: 422,
  EMAIL_CODE_EXPIRED: 409,
  RATE_LIMITED: 429,
  SEARCH_UNAVAILABLE: 503,
  INTERNAL: 500,
};

export const ERROR_DEFAULT_MESSAGE: Readonly<Record<ErrorCode, string>> = {
  VALIDATION_FAILED: 'Validation failed',
  UNAUTHENTICATED: 'Authentication required',
  INTERNAL_AUTH_FAILED: 'Internal authentication failed',
  POLICY_ACK_REQUIRED: 'Terms and privacy acknowledgement required',
  ACCOUNT_BANNED: 'Account is banned',
  CHULA_ACCOUNT_REQUIRED: 'Chulalongkorn student account required',
  REAUTH_REQUIRED: 'Recent login required',
  REAUTH_ACCOUNT_MISMATCH: 'Re-authentication used a different account',
  FORBIDDEN: 'Forbidden',
  NOT_FOUND: 'Not found',
  QUOTA_EXCEEDED: 'Active listing limit reached',
  RENEW_NOT_AVAILABLE: 'Listing cannot be renewed in its current state',
  RENEW_WINDOW_CLOSED: 'Renewal grace window has closed',
  INVALID_STATE: 'Action not allowed in the current state',
  ANNOUNCEMENT_OVERLAP: 'Announcement window overlaps an existing announcement',
  ALREADY_REPORTED: 'Listing already reported by this user',
  UPLOAD_LIMIT_REACHED: 'Too many unpublished uploads',
  IMAGE_INVALID: 'Uploaded image is invalid or unavailable',
  EMAIL_CODE_INVALID: 'Verification code is incorrect',
  EMAIL_CODE_EXPIRED: 'Verification code has expired; request a new one',
  RATE_LIMITED: 'Rate limit exceeded',
  SEARCH_UNAVAILABLE: 'Search is temporarily unavailable',
  INTERNAL: 'Internal server error',
};

export interface ApiErrorBody {
  error: {
    code: ErrorCode;
    message: string;
    details?: Record<string, unknown>;
  };
}
