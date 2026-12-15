import type { Db } from '@chula-marketplace/db';
import { describe, expect, it, vi } from 'vitest';
import type { Config } from '../common/config.ts';
import type { MetaRepository } from '../data/repositories/meta.repository.ts';
import { MetaService } from './meta.service.ts';

describe('MetaService.getMeta', () => {
  it('populates per-category live counts and total across active categories', async () => {
    const metaRepo = {
      listActiveCategories: vi.fn(async () => [
        { id: 1, slug: 'electronics', nameTh: 'อิเล็กทรอนิกส์', shortNameTh: 'อิเล็กทรอนิกส์', nameEn: 'Electronics' },
        { id: 2, slug: 'appliances', nameTh: 'เครื่องใช้ไฟฟ้า', shortNameTh: 'เครื่องใช้ไฟฟ้า', nameEn: 'Appliances' },
        { id: 11, slug: 'other', nameTh: 'อื่น ๆ', shortNameTh: 'อื่น ๆ', nameEn: 'Other' },
      ]),
      listActiveDormBuildings: vi.fn(async () => []),
      listPredefinedTags: vi.fn(async () => ['ฟรี']),
      countLiveItemsByCategory: vi.fn(async () => [
        { categoryId: 1, count: 4 },
        { categoryId: 11, count: 1 },
      ]),
    } as unknown as MetaRepository;

    const config = {
      MAX_ACTIVE_LISTINGS: 5,
      POLICY_TOS_VERSION: '2026-12',
      POLICY_PRIVACY_VERSION: '2026-12',
    } as Config;

    const service = new MetaService({} as Db, config, metaRepo);
    const res = await service.getMeta();

    expect(res.liveTotalCount).toBe(5);
    expect(res.liveCategoryCounts).toEqual({
      '1': 4,
      '2': 0,
      '11': 1,
    });
  });
});
