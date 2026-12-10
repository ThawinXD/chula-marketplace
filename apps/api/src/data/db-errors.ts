export const PG_UNIQUE_VIOLATION = '23505';
export const PG_EXCLUSION_VIOLATION = '23P01';

/**
 * Expected database constraint violation returned by repositories so services can map it
 * to the appropriate domain AppError code.
 */
export class DbConflict extends Error {
  readonly sqlState: string;
  readonly constraint: string | undefined;

  constructor(sqlState: string, constraint?: string) {
    super(`Database conflict (${sqlState}${constraint ? `: ${constraint}` : ''})`);
    this.name = 'DbConflict';
    this.sqlState = sqlState;
    this.constraint = constraint;
  }
}

export function isPgError(error: unknown): error is { code: string; constraint?: string } {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof (error as { code: unknown }).code === 'string'
  );
}

export function rethrowDbConflict(error: unknown): never {
  if (isPgError(error) && (error.code === PG_UNIQUE_VIOLATION || error.code === PG_EXCLUSION_VIOLATION)) {
    throw new DbConflict(error.code, error.constraint);
  }
  throw error;
}
