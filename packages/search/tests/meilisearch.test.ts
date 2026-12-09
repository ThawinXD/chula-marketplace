// Meilisearch behaves the way the design relies on: settings, Thai and mixed Thai/English
// matching, the live-listing filter, sorting, displayed fields and what each API key may do.
import { randomUUID } from 'node:crypto';
import { MeilisearchApiError, type Meilisearch } from 'meilisearch';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import settings from '../settings.json' with { type: 'json' };
import { quoteFilterValue } from '../src/filter.ts';
import { INDEX_UID, setupSearch } from '../src/setup.ts';
import { startSearch, type TestSearch } from '../src/testing.ts';

/** A search document as the SEARCH_SYNC handler builds it. */
interface ItemDocument {
  id: string;
  title: string;
  description: string;
  tags: string[];
  priceThb: number;
  categoryId: number;
  dormBuildingId: number | null;
  status: string;
  expiresAtUnix: number;
  publishedAtUnix: number;
  sellerVerified: boolean;
  coverImageBaseUrl: string;
}

const NOW = Math.floor(Date.now() / 1000);
const DAY = 86_400;
const CATEGORY = { appliances: 2, furniture: 3, books: 4, kitchen: 9 };

let search: TestSearch;
let writer: Meilisearch;
let reader: Meilisearch;

function item(id: keyof typeof ITEMS, fields: Partial<ItemDocument>): ItemDocument {
  const uuid = IDS[id];
  return {
    id: uuid,
    title: '',
    description: '',
    tags: [],
    priceThb: 100,
    categoryId: CATEGORY.appliances,
    dormBuildingId: 1,
    status: 'ACTIVE',
    expiresAtUnix: NOW + 7 * DAY,
    publishedAtUnix: NOW - DAY,
    sellerVerified: true,
    coverImageBaseUrl: `https://img.test/items/${uuid}/${randomUUID()}`,
    ...fields,
  };
}

const IDS = {
  fridge: randomUUID(),
  fan: randomUUID(),
  wardrobe: randomUUID(),
  riceCooker: randomUUID(),
  textbook: randomUUID(),
  expiredFan: randomUUID(),
  soldFridge: randomUUID(),
  reviewedFridge: randomUUID(),
};

const ITEMS = {
  fridge: { title: 'ตู้เย็นมินิ Sharp 1.7 คิว', priceThb: 2500, tags: ['ตู้เย็น'], description: 'ใช้งานได้ปกติ ย้ายหอเลยปล่อย', publishedAtUnix: NOW - 1 * DAY },
  fan: { title: 'พัดลม Hatari 16 นิ้ว', priceThb: 450, tags: ['พัดลม'], description: 'ลมแรง เสียงเบา', dormBuildingId: 2, publishedAtUnix: NOW - 2 * DAY },
  wardrobe: { title: 'ตู้เสื้อผ้าพลาสติก 3 ชั้น', priceThb: 300, categoryId: CATEGORY.furniture, publishedAtUnix: NOW - 3 * DAY },
  riceCooker: { title: 'หม้อหุงข้าว Toshiba 1 ลิตร', priceThb: 600, categoryId: CATEGORY.kitchen, dormBuildingId: 3, publishedAtUnix: NOW - 4 * DAY },
  textbook: { title: 'หนังสือ Calculus 1 มือสอง', priceThb: 200, categoryId: CATEGORY.books, tags: ['ของ "แท้" \\ ราคาดี'], dormBuildingId: null, publishedAtUnix: NOW - 5 * DAY },
  // Never shown: expired, sold, or held for review (the filter applies even if SEARCH_SYNC hasn't run yet).
  expiredFan: { title: 'พัดลมตั้งโต๊ะ', priceThb: 150, expiresAtUnix: NOW - 60 },
  soldFridge: { title: 'ตู้เย็น 2 ประตู', priceThb: 4000, status: 'SOLD' },
  reviewedFridge: { title: 'ตู้เย็นสภาพดี', priceThb: 1800, status: 'UNDER_REVIEW' },
} satisfies Record<string, Partial<ItemDocument>>;

const LIVE = `status = "ACTIVE" AND expiresAtUnix > ${NOW}`;
const nameOf = Object.fromEntries(Object.entries(IDS).map(([name, id]) => [id, name]));

async function find(q: string, opts: { filter?: string; sort?: string[] } = {}) {
  const res = await reader.index(INDEX_UID).search<ItemDocument>(q, {
    filter: opts.filter ? `${LIVE} AND ${opts.filter}` : LIVE,
    ...(opts.sort ? { sort: opts.sort } : {}),
    limit: 20,
  });
  return res.hits.map((h) => nameOf[h.id]);
}

async function expectStatus(promise: Promise<unknown>, status: number) {
  const error = await promise.then(() => undefined, (e: unknown) => e);
  expect(error).toBeInstanceOf(MeilisearchApiError);
  expect((error as MeilisearchApiError).response.status).toBe(status);
}

beforeAll(async () => {
  search = await startSearch();
  writer = search.client(search.writeKey);
  reader = search.client(search.searchKey);
  const docs = Object.entries(ITEMS).map(([name, fields]) => item(name as keyof typeof ITEMS, fields));
  const task = await writer.index(INDEX_UID).addDocuments(docs).waitTask();
  expect(task.status).toBe('succeeded');
});

afterAll(async () => {
  await search?.container.stop();
});

describe('setup', () => {
  it('applies settings.json', async () => {
    const applied = await search.client(search.masterKey).index(INDEX_UID).getSettings();
    expect(applied.searchableAttributes).toEqual(settings.searchableAttributes);
    expect([...(applied.filterableAttributes ?? [])].sort()).toEqual([...settings.filterableAttributes].sort());
    expect([...(applied.sortableAttributes ?? [])].sort()).toEqual([...settings.sortableAttributes].sort());
    expect(applied.displayedAttributes).toEqual(settings.displayedAttributes);
    expect(applied.localizedAttributes).toEqual(settings.localizedAttributes);
    expect(applied.pagination?.maxTotalHits).toBe(1000);
  });

  it('can run again and returns the same keys', async () => {
    const again = await setupSearch(search.client(search.masterKey));
    expect(again).toEqual({ searchKey: search.searchKey, writeKey: search.writeKey });
  });
});

describe('matching Thai and mixed Thai/English titles', () => {
  it.each([
    ['ตู้เย็น', 'fridge'],
    ['พัดลม', 'fan'],
    ['หม้อหุงข้าว', 'riceCooker'],
    ['ตู้เสื้อผ้า', 'wardrobe'],
    ['hatari', 'fan'],
    ['Hatari 16', 'fan'],
    ['พัดลม hatari', 'fan'],
    ['calculus', 'textbook'],
    ['sharp', 'fridge'],
  ])('"%s" finds the %s first', async (q, expected) => {
    expect((await find(q))[0]).toBe(expected);
  });

  it('matches words in the description, without returning the description', async () => {
    const res = await reader.index(INDEX_UID).search<ItemDocument>('ย้ายหอ', { filter: LIVE });
    expect(res.hits.map((h) => nameOf[h.id])).toEqual(['fridge']);
    expect(res.hits[0]).not.toHaveProperty('description');
  });
});

describe('the live-listing filter (status = ACTIVE and not expired)', () => {
  it('never returns expired, sold or held listings', async () => {
    const all = await find('');
    expect(all.sort()).toEqual(['fan', 'fridge', 'riceCooker', 'textbook', 'wardrobe']);
    expect(await find('ตู้เย็น')).toEqual(['fridge']);
    expect(await find('พัดลม')).toEqual(['fan']);
  });
});

describe('browse filters and sorting', () => {
  it('filters by category, dorm and price range', async () => {
    expect(await find('', { filter: `categoryId = ${CATEGORY.kitchen}` })).toEqual(['riceCooker']);
    expect(await find('', { filter: 'dormBuildingId = 2' })).toEqual(['fan']);
    expect((await find('', { filter: 'priceThb >= 300 AND priceThb <= 600' })).sort()).toEqual(['fan', 'riceCooker', 'wardrobe']);
  });

  it('filters by a tag containing quotes and a backslash when quoted with quoteFilterValue', async () => {
    const tag = ITEMS.textbook.tags[0]!;
    expect(await find('', { filter: `tags IN [${quoteFilterValue(tag)}, ${quoteFilterValue('พัดลม')}]` })).toEqual(
      expect.arrayContaining(['textbook', 'fan']),
    );
    expect(await find('', { filter: `tags IN [${quoteFilterValue(tag)}]` })).toEqual(['textbook']);
  });

  it('sorts by newest and by price', async () => {
    expect(await find('', { sort: ['publishedAtUnix:desc'] })).toEqual(['fridge', 'fan', 'wardrobe', 'riceCooker', 'textbook']);
    expect(await find('', { sort: ['priceThb:asc'] })).toEqual(['textbook', 'wardrobe', 'fan', 'riceCooker', 'fridge']);
    expect(await find('', { sort: ['priceThb:desc'] })).toEqual(['fridge', 'riceCooker', 'fan', 'wardrobe', 'textbook']);
  });

  it('returns only the displayed attributes, so nothing else can leak into search results', async () => {
    const res = await reader.index(INDEX_UID).search('', { filter: LIVE });
    for (const hit of res.hits) expect(Object.keys(hit).sort()).toEqual([...settings.displayedAttributes].sort());
  });
});

describe('scoped API keys', () => {
  it('lets the search key search, and nothing else', async () => {
    const index = reader.index(INDEX_UID);
    await expectStatus(index.addDocuments([item('fan', { title: 'แก้ไขโดยคีย์ค้นหา' })]), 403);
    await expectStatus(index.deleteDocument(IDS.fan), 403);
    await expectStatus(index.getDocuments({ limit: 1 }), 403);
    await expectStatus(index.getSettings(), 403);
    await expectStatus(reader.getKeys(), 403);
  });

  it('lets the write key sync documents and page through IDs, but not search', async () => {
    const index = writer.index(INDEX_UID);
    await expectStatus(index.search('ตู้เย็น'), 403);
    await expectStatus(writer.getKeys(), 403);

    // The nightly reconcile pages through every document ID.
    const page = await index.getDocuments({ fields: ['id'], limit: 100 });
    expect(page.results).toHaveLength(Object.keys(ITEMS).length);

    // SEARCH_SYNC: upsert, then delete once the listing ends.
    const extra = item('fan', { id: randomUUID(), title: 'โต๊ะญี่ปุ่นพับได้', categoryId: CATEGORY.furniture });
    expect((await index.addDocuments([extra]).waitTask()).status).toBe('succeeded');
    expect((await find('โต๊ะญี่ปุ่น')).length).toBe(1);
    expect((await index.deleteDocument(extra.id).waitTask()).status).toBe('succeeded');
    expect(await find('โต๊ะญี่ปุ่น')).toEqual([]);

    // The API applies settings.json on startup.
    expect((await index.updateSettings(settings as never).waitTask()).status).toBe('succeeded');
  });

  it('keeps both keys away from other indexes', async () => {
    await search.client(search.masterKey).createIndex('other').waitTask();
    await expectStatus(reader.index('other').search(''), 403);
    await expectStatus(writer.index('other').addDocuments([{ id: 1 }]), 403);
  });
});
