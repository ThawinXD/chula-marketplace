import { describe, expect, it, vi } from 'vitest';
import { BUCKETS, setupGarage, type GarageCli } from '../src/setup.ts';

const VALID_OPTS = {
  accessKeyId: 'GK0123456789abcdef01234567',
  secretAccessKey: 'a'.repeat(64),
  imgHost: 'img.example.com',
  capacity: '10G',
};

function makeGarageStub(bucketInfoImagesOutput: string): { garage: GarageCli; calls: string[][] } {
  const calls: string[][] = [];
  const garage: GarageCli = vi.fn(async (args: string[]) => {
    calls.push(args);
    if (args[0] === 'layout' && args[1] === 'show') {
      return 'Current cluster layout version: 1\n';
    }
    if (args[0] === 'key' && args[1] === 'list') {
      return `${VALID_OPTS.accessKeyId} marketplace-api\n`;
    }
    if (args[0] === 'bucket' && args[1] === 'info' && args[2] === BUCKETS.images) {
      return bucketInfoImagesOutput;
    }
    return '';
  });
  return { garage, calls };
}

describe('setupGarage website alias check', () => {
  it('adds the alias even when a hyphen-prefixed alias exists', async () => {
    const { garage, calls } = makeGarageStub('Bucket: images\nWebsite aliases: preview-img.example.com\n');
    await setupGarage(garage, VALID_OPTS);
    expect(calls).toContainEqual(['bucket', 'alias', BUCKETS.images, 'img.example.com']);
  });

  it('skips aliasing when the exact hostname is already configured', async () => {
    const { garage, calls } = makeGarageStub('Bucket: images\nWebsite aliases: foo, img.example.com\n');
    await setupGarage(garage, VALID_OPTS);
    expect(calls.some((c) => c[0] === 'bucket' && c[1] === 'alias')).toBe(false);
  });
});
