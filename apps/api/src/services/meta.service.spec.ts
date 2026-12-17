import type { Db } from '@chula-marketplace/db';
import { LIMITS } from '@chula-marketplace/shared';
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

describe('MetaService.getSearchSuggestions', () => {
  function makeService(
    titles: Array<{ sellerId: string; title: string }>,
    tags: Array<{ sellerId: string; name: string }> = [],
  ): MetaService {
    const metaRepo = {
      listLiveTitles: vi.fn(async () => titles),
      listLiveTagNames: vi.fn(async () => tags),
    } as unknown as MetaRepository;
    return new MetaService({} as Db, {} as Config, metaRepo);
  }

  it('counts each seller once per word, however many listings use it', async () => {
    const service = makeService([
      { sellerId: 'seller-a', title: 'desk lamp' },
      { sellerId: 'seller-a', title: 'desk chair' },
      { sellerId: 'seller-a', title: 'Desk fan' },
      { sellerId: 'seller-b', title: 'desk mirror' },
    ]);
    const res = await service.getSearchSuggestions();
    expect(res.suggestions[0]).toEqual({ text: 'desk', kind: 'word', sellers: 2 });
    expect(res.suggestions).toContainEqual({ text: 'lamp', kind: 'word', sellers: 1 });
  });

  it(`keeps words used by at least ${LIMITS.searchSuggestionMinSellers} seller(s), most-used first`, async () => {
    const service = makeService(
      [
        { sellerId: 'seller-a', title: 'kettle' },
        { sellerId: 'seller-a', title: 'kettle' },
        { sellerId: 'seller-a', title: 'toaster' },
        { sellerId: 'seller-b', title: 'toaster' },
      ],
      [
        { sellerId: 'seller-a', name: 'vintage' },
        { sellerId: 'seller-b', name: 'retro' },
      ],
    );
    const res = await service.getSearchSuggestions();
    expect(res.suggestions[0]).toEqual({ text: 'toaster', kind: 'word', sellers: 2 });
    for (const s of res.suggestions) expect(s.sellers).toBeGreaterThanOrEqual(LIMITS.searchSuggestionMinSellers);
    if (LIMITS.searchSuggestionMinSellers <= 1) {
      expect(res.suggestions).toEqual(
        expect.arrayContaining([
          { text: 'kettle', kind: 'word', sellers: 1 },
          { text: 'vintage', kind: 'tag', sellers: 1 },
        ]),
      );
    }
  });

  it('skips tags that look like handles, links or IDs, and tags without letters', async () => {
    const names = ['@shop', 'line.me', 'abc123', 'http:x', 'a/b', '2024', 'x', 'Kettle', 'ตู้เย็น2ประตู'];
    const tags = ['seller-a', 'seller-b'].flatMap((sellerId) => names.map((name) => ({ sellerId, name })));
    const res = await makeService([], tags).getSearchSuggestions();
    expect(res.suggestions).toEqual([
      { text: 'kettle', kind: 'tag', sellers: 2 },
      { text: 'ตู้เย็น2ประตู', kind: 'tag', sellers: 2 },
    ]);
  });

  it('lists text that is both a tag and a title word once, as a tag with the larger count', async () => {
    const service = makeService(
      [
        { sellerId: 'seller-a', title: 'kettle' },
        { sellerId: 'seller-b', title: 'kettle' },
        { sellerId: 'seller-c', title: 'kettle' },
        { sellerId: 'seller-a', title: 'fan' },
        { sellerId: 'seller-b', title: 'fan' },
        { sellerId: 'seller-a', title: 'microwave' },
        { sellerId: 'seller-b', title: 'microwave' },
      ],
      [
        { sellerId: 'seller-a', name: 'kettle' },
        { sellerId: 'seller-b', name: 'kettle' },
        { sellerId: 'seller-a', name: 'fan' },
        { sellerId: 'seller-b', name: 'fan' },
        { sellerId: 'seller-c', name: 'fan' },
        { sellerId: 'seller-d', name: 'fan' },
      ],
    );
    const res = await service.getSearchSuggestions();
    expect(res.suggestions).toEqual([
      { text: 'fan', kind: 'tag', sellers: 4 },
      { text: 'kettle', kind: 'tag', sellers: 3 },
      { text: 'microwave', kind: 'word', sellers: 2 },
    ]);
  });

  it(`caps the combined list at ${LIMITS.searchSuggestionsMax}, most sellers first`, async () => {
    const letters = 'abcdefghijklmnopqrstuvwxyz';
    const word = (prefix: string, i: number) =>
      prefix + letters[Math.floor(i / 676) % 26]! + letters[Math.floor(i / 26) % 26]! + letters[i % 26]!;
    const wordList = Array.from({ length: 250 }, (_, i) => word('qw', i));
    const tagList = Array.from({ length: 250 }, (_, i) => word('zt', i));
    const titles = ['seller-a', 'seller-b'].map((sellerId) => ({ sellerId, title: wordList.join(' ') }));
    // One more seller for a single word, so it must rank first.
    titles.push({ sellerId: 'seller-c', title: wordList[249]! });
    const tags = ['seller-a', 'seller-b'].flatMap((sellerId) => tagList.map((name) => ({ sellerId, name })));

    const res = await makeService(titles, tags).getSearchSuggestions();
    expect(res.suggestions).toHaveLength(LIMITS.searchSuggestionsMax);
    expect(res.suggestions[0]).toEqual({ text: wordList[249], kind: 'word', sellers: 3 });
    expect(res.suggestions.slice(1).every((s) => s.sellers === 2)).toBe(true);
  });

  it('returns only text, kind and sellers, never seller IDs', async () => {
    const service = makeService(
      [
        { sellerId: 'seller-a', title: 'ตู้เย็น Hatari 16 นิ้ว' },
        { sellerId: 'seller-b', title: 'ขาย ตู้เย็น hatari' },
      ],
      [
        { sellerId: 'seller-a', name: 'เครื่องใช้ไฟฟ้า' },
        { sellerId: 'seller-b', name: 'เครื่องใช้ไฟฟ้า' },
      ],
    );
    const res = await service.getSearchSuggestions();
    expect(Object.keys(res)).toEqual(['suggestions']);
    expect(res.suggestions.length).toBeGreaterThan(0);
    for (const s of res.suggestions) {
      expect(Object.keys(s).sort()).toEqual(['kind', 'sellers', 'text']);
    }
    expect(res.suggestions).toContainEqual({ text: 'ตู้เย็น', kind: 'word', sellers: 2 });
    expect(res.suggestions).toContainEqual({ text: 'hatari', kind: 'word', sellers: 2 });
    expect(res.suggestions).toContainEqual({ text: 'เครื่องใช้ไฟฟ้า', kind: 'tag', sellers: 2 });
    expect(JSON.stringify(res)).not.toContain('seller-');
  });
});
