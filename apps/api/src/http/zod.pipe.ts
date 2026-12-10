import type { PipeTransform } from '@nestjs/common';
import type { z } from 'zod';
import { AppError } from '../common/app-error.ts';

export function fieldErrors(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.map(String).join('.') : '_';
    if (!(key in fields)) {
      fields[key] = issue.message;
    }
  }
  return fields;
}

/**
 * Validates one controller argument (@Body, @Query, @Param) against a @chula-marketplace/shared
 * Zod schema and throws AppError('VALIDATION_FAILED', { fields }) on failure.
 */
export function zod<T>(schema: z.ZodType<T>): PipeTransform<unknown, T> {
  return {
    transform(value: unknown): T {
      const result = schema.safeParse(value);
      if (!result.success) {
        throw new AppError('VALIDATION_FAILED', { fields: fieldErrors(result.error) });
      }
      return result.data;
    },
  };
}
