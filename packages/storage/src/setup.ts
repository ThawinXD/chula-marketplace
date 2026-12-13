// One-time Garage setup, written to be safe to run again: each step checks what
// already exists, because Garage refuses to create a key or bucket twice.

/** Runs one `garage` CLI command inside the Garage container and returns its stdout. Throws on failure. */
export type GarageCli = (args: string[]) => Promise<string>;

export const BUCKETS = {
  /** Raw browser uploads, private, expire after 1 day. Keys: {userId}/{uploadId}. */
  uploads: 'uploads',
  /** Processed images, public through the website endpoint. Keys: items/{itemId}/{imageId}-full.webp, -thumb.webp, avatars/{avatarId}.webp. */
  images: 'images',
} as const;

/** The only S3 key, used by the API. */
export const API_KEY_NAME = 'marketplace-api';

/** S3 settings every client of this Garage must use. */
export const S3_REGION = 'garage';

export interface GarageSetupOptions {
  /** Access key ID for the API: "GK" followed by 24 hex digits. */
  accessKeyId: string;
  /** Secret access key for the API: 64 hex digits. */
  secretAccessKey: string;
  /** Public hostname of the image CDN, e.g. img.example.com. The website endpoint serves the images bucket for this Host. */
  imgHost: string;
  /** Storage capacity given to this node, e.g. "200G" in production. */
  capacity: string;
}

const KEY_ID = /^GK[0-9a-f]{24}$/;
const SECRET = /^[0-9a-f]{64}$/;

export async function setupGarage(garage: GarageCli, opts: GarageSetupOptions): Promise<void> {
  if (!KEY_ID.test(opts.accessKeyId)) throw new Error('accessKeyId must be "GK" followed by 24 lowercase hex digits');
  if (!SECRET.test(opts.secretAccessKey)) throw new Error('secretAccessKey must be 64 lowercase hex digits');

  // 1. Give this single node a storage role. A fresh cluster has layout version 0.
  const layout = await garage(['layout', 'show']);
  const version = Number(/Current cluster layout version: (\d+)/.exec(layout)?.[1] ?? NaN);
  if (Number.isNaN(version)) throw new Error(`Unexpected "garage layout show" output:\n${layout}`);
  if (version === 0) {
    const nodeId = /[0-9a-f]{64}/.exec(await garage(['node', 'id', '-q']))?.[0];
    if (!nodeId) throw new Error('Could not read the Garage node ID');
    await garage(['layout', 'assign', '-z', 'home', '-c', opts.capacity, nodeId]);
    await garage(['layout', 'apply', '--version', '1']);
  }

  // 2. The API's key. Importing a known key (rather than creating one) keeps .env and Garage in step.
  const keys = await garage(['key', 'list']);
  if (!keys.includes(opts.accessKeyId)) {
    await garage(['key', 'import', '--yes', '-n', API_KEY_NAME, opts.accessKeyId, opts.secretAccessKey]);
  }

  // 3. Both buckets, each read/write/owner for that key only.
  for (const bucket of Object.values(BUCKETS)) {
    const exists = await garage(['bucket', 'info', bucket]).then(
      () => true,
      () => false,
    );
    if (!exists) await garage(['bucket', 'create', bucket]);
    await garage(['bucket', 'allow', '--read', '--write', '--owner', bucket, '--key', opts.accessKeyId]);
  }

  // 4. Public reads of images through the website endpoint, for Host: img.<domain>.
  await garage(['bucket', 'website', '--allow', BUCKETS.images]);
  const images = await garage(['bucket', 'info', BUCKETS.images]);
  const escapedHost = opts.imgHost.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (!new RegExp(`(?:^|[\\s,])${escapedHost}(?:[\\s,]|$)`, 'm').test(images)) {
    await garage(['bucket', 'alias', BUCKETS.images, opts.imgHost]);
  }
}
