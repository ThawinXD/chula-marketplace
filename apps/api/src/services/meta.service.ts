import type { Db } from '@chula-marketplace/db';
import {
  codePointLength,
  extractSuggestionWords,
  LIMITS,
  maxUnpublishedUploadsFor,
  normalizeSuggestionText,
  pickSuggestions,
  type MetaResponse,
  type SearchSuggestion,
  type SearchSuggestionsResponse,
} from '@chula-marketplace/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { Config } from '../common/config.ts';
import { CONFIG, DB } from '../common/tokens.ts';
import { MetaRepository } from '../data/repositories/meta.repository.ts';

/**
 * Whether a normalized tag may be offered as a search suggestion: within the suggestion length
 * limits, has a letter, and doesn't look like a handle, link or ID (the same rule titles use:
 * "@", "/", ":" or a dot inside, or Latin letters mixed with digits).
 */
function isSuggestibleTag(tag: string): boolean {
  const { min, max } = LIMITS.searchSuggestionWordChars;
  const len = codePointLength(tag);
  if (len < min || len > max) return false;
  if (!/\p{L}/u.test(tag)) return false;
  if (/[@/:]|\.\S/.test(tag)) return false;
  if (/[a-z]/i.test(tag) && /\d/.test(tag)) return false;
  return true;
}

/** Adds one seller to a text's seller set. */
function addSeller(sellersByText: Map<string, Set<string>>, text: string, sellerId: string): void {
  let sellers = sellersByText.get(text);
  if (!sellers) {
    sellers = new Set();
    sellersByText.set(text, sellers);
  }
  sellers.add(sellerId);
}

function toCounts(sellersByText: ReadonlyMap<string, ReadonlySet<string>>): Map<string, number> {
  return new Map([...sellersByText].map(([text, sellers]) => [text, sellers.size]));
}

@Injectable()
export class MetaService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CONFIG) private readonly config: Config,
    private readonly metaRepo: MetaRepository,
  ) {}

  async getMeta(): Promise<MetaResponse> {
    const [categories, dormBuildings, predefinedTags, liveRows] = await Promise.all([
      this.metaRepo.listActiveCategories(this.db),
      this.metaRepo.listActiveDormBuildings(this.db),
      this.metaRepo.listPredefinedTags(this.db),
      this.metaRepo.countLiveItemsByCategory(this.db),
    ]);

    const countMap = new Map(liveRows.map((row) => [row.categoryId, row.count]));
    const liveCategoryCounts: Record<string, number> = {};
    let liveTotalCount = 0;
    for (const cat of categories) {
      const count = countMap.get(cat.id) ?? 0;
      liveCategoryCounts[String(cat.id)] = count;
      liveTotalCount += count;
    }

    return {
      categories,
      dormBuildings,
      predefinedTags,
      liveCategoryCounts,
      liveTotalCount,
      limits: {
        ...LIMITS,
        maxActiveListings: this.config.MAX_ACTIVE_LISTINGS,
        imagesPerListing: {
          min: this.config.IMAGES_PER_LISTING_MIN,
          max: this.config.IMAGES_PER_LISTING_MAX,
        },
        maxUnpublishedUploads: maxUnpublishedUploadsFor(this.config.IMAGES_PER_LISTING_MAX),
      },
      policyVersions: {
        tos: this.config.POLICY_TOS_VERSION,
        privacy: this.config.POLICY_PRIVACY_VERSION,
      },
    };
  }

  /**
   * Search-box suggestions from live listings: words from titles and the tags sellers chose, each
   * counted by how many different sellers use it. Only text and counts leave this method.
   */
  async getSearchSuggestions(): Promise<SearchSuggestionsResponse> {
    const [titleRows, tagRows] = await Promise.all([
      this.metaRepo.listLiveTitles(this.db),
      this.metaRepo.listLiveTagNames(this.db),
    ]);

    const wordSellers = new Map<string, Set<string>>();
    for (const { sellerId, title } of titleRows) {
      for (const word of extractSuggestionWords(title)) addSeller(wordSellers, word, sellerId);
    }

    const tagSellers = new Map<string, Set<string>>();
    for (const { sellerId, name } of tagRows) {
      const tag = normalizeSuggestionText(name);
      if (isSuggestibleTag(tag)) addSeller(tagSellers, tag, sellerId);
    }

    // A text that is both a tag and a title word is listed once, as a tag, with the larger count.
    const merged = new Map<string, SearchSuggestion>();
    for (const { text, sellers } of pickSuggestions(toCounts(tagSellers))) {
      merged.set(text, { text, kind: 'tag', sellers });
    }
    for (const { text, sellers } of pickSuggestions(toCounts(wordSellers))) {
      const tag = merged.get(text);
      if (tag) tag.sellers = Math.max(tag.sellers, sellers);
      else merged.set(text, { text, kind: 'word', sellers });
    }

    const suggestions = [...merged.values()].sort(
      (x, y) =>
        y.sellers - x.sellers ||
        codePointLength(x.text) - codePointLength(y.text) ||
        x.text.localeCompare(y.text, 'th'),
    );
    return { suggestions: suggestions.slice(0, LIMITS.searchSuggestionsMax) };
  }
}
