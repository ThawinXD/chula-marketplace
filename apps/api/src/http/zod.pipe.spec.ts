import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AppError } from '../common/app-error.ts';
import { zod } from './zod.pipe.ts';

describe('zod pipe', () => {
  const schema = z.object({
    title: z.string().trim().min(3),
    nested: z.object({ count: z.number().int().positive() }),
  });

  it('returns parsed output on valid input', () => {
    const pipe = zod(schema);
    expect(pipe.transform({ title: '  hello  ', nested: { count: 2 } }, {} as never)).toEqual({
      title: 'hello',
      nested: { count: 2 },
    });
  });

  it('throws AppError(VALIDATION_FAILED) with dotted field errors on failure', () => {
    const pipe = zod(schema);
    try {
      pipe.transform({ title: 'a', nested: { count: 0 } }, {} as never);
      expect.unreachable('expected AppError');
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      const appErr = error as AppError;
      expect(appErr.code).toBe('VALIDATION_FAILED');
      expect(Object.keys((appErr.details as { fields: Record<string, string> }).fields)).toEqual([
        'title',
        'nested.count',
      ]);
    }
  });
});
