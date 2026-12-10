import type { Db } from '@chula-marketplace/db';
import { LIMITS, type MetaResponse } from '@chula-marketplace/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { Config } from '../common/config.ts';
import { CONFIG, DB } from '../common/tokens.ts';
import { MetaRepository } from '../data/repositories/meta.repository.ts';

@Injectable()
export class MetaService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CONFIG) private readonly config: Config,
    private readonly metaRepo: MetaRepository,
  ) {}

  async getMeta(): Promise<MetaResponse> {
    const [categories, dormBuildings, predefinedTags] = await Promise.all([
      this.metaRepo.listActiveCategories(this.db),
      this.metaRepo.listActiveDormBuildings(this.db),
      this.metaRepo.listPredefinedTags(this.db),
    ]);

    return {
      categories,
      dormBuildings,
      predefinedTags,
      limits: {
        ...LIMITS,
        maxActiveListings: this.config.MAX_ACTIVE_LISTINGS,
      },
      policyVersions: {
        tos: this.config.POLICY_TOS_VERSION,
        privacy: this.config.POLICY_PRIVACY_VERSION,
      },
    };
  }
}
