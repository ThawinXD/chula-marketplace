// Garage behaves the way the design relies on: bucket setup, the uploads
// bucket rules, presigned POST uploads, the public website endpoint and its limits.
import { randomUUID } from 'node:crypto';
import http from 'node:http';
import {
  DeleteObjectsCommand,
  GetBucketCorsCommand,
  GetBucketLifecycleConfigurationCommand,
  GetObjectCommand,
  HeadBucketCommand,
  ListObjectsV2Command,
  PutBucketCorsCommand,
  PutBucketLifecycleConfigurationCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BUCKETS, S3_REGION, setupGarage } from '../src/setup.ts';
import { startStorage, type TestStorage } from '../src/testing.ts';

const MB = 1024 * 1024;
const UPLOAD_MAX_BYTES = 3 * MB; // LIMITS.uploadMaxBytes
const WEB_ORIGIN = 'https://marketplace.test';
const PUBLIC_UPLOAD_ENDPOINT = 'https://upload.marketplace.test';
// The first bytes of a JPEG file; Garage doesn't look inside, the API does.
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(1020, 7)]);

let storage: TestStorage;
let s3: S3Client;

beforeAll(async () => {
  storage = await startStorage();
  s3 = storage.s3();
});

afterAll(async () => {
  s3?.destroy();
  await storage?.container.stop();
});

/** GET on the website endpoint with a chosen Host header, as Cloudflare forwards it. */
function webGet(path: string, host: string): Promise<{ status: number; contentType?: string; body: Buffer }> {
  const url = new URL(path, storage.webEndpoint);
  return new Promise((resolve, reject) => {
    const req = http.get(url, { headers: { host } }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () =>
        resolve({ status: res.statusCode ?? 0, contentType: res.headers['content-type'], body: Buffer.concat(chunks) }),
      );
    });
    req.on('error', reject);
  });
}

async function putImage(key: string, body: Buffer = JPEG) {
  await s3.send(new PutObjectCommand({ Bucket: BUCKETS.images, Key: key, Body: body, ContentType: 'image/webp' }));
}

describe('setup', () => {
  it('can run again without changing anything', async () => {
    await setupGarage(storage.garage, {
      accessKeyId: storage.accessKeyId,
      secretAccessKey: storage.secretAccessKey,
      imgHost: storage.imgHost,
      capacity: '1G',
    });
    const keys = await storage.garage(['key', 'list']);
    expect(keys.split('\n').filter((l) => l.includes(storage.accessKeyId))).toHaveLength(1);
    const buckets = await storage.garage(['bucket', 'list']);
    expect(buckets.match(/\buploads\b/g)).toHaveLength(1);
    expect(buckets.match(/\bimages\b/g)).toHaveLength(1);
  });

  it('refuses malformed keys before touching Garage', async () => {
    const opts = { accessKeyId: 'GKnothex', secretAccessKey: 'x', imgHost: 'img.test', capacity: '1G' };
    await expect(setupGarage(storage.garage, opts)).rejects.toThrow(/accessKeyId/);
  });
});

describe('the API key', () => {
  it('reaches both buckets', async () => {
    await s3.send(new HeadBucketCommand({ Bucket: BUCKETS.uploads }));
    await s3.send(new HeadBucketCommand({ Bucket: BUCKETS.images }));
  });

  it('lists uploads by user prefix, as the upload-slot limit does', async () => {
    const userId = randomUUID();
    for (let i = 0; i < 2; i++) {
      await s3.send(new PutObjectCommand({ Bucket: BUCKETS.uploads, Key: `${userId}/${randomUUID()}`, Body: JPEG }));
    }
    const listed = await s3.send(new ListObjectsV2Command({ Bucket: BUCKETS.uploads, Prefix: `${userId}/` }));
    expect(listed.Contents).toHaveLength(2);
    expect(listed.Contents?.every((o) => o.LastModified instanceof Date)).toBe(true);
  });

  it('treats deleting a missing key as success, so purge retries are safe', async () => {
    const present = `items/${randomUUID()}/${randomUUID()}-full.webp`;
    const missing = `items/${randomUUID()}/${randomUUID()}-thumb.webp`;
    await putImage(present);
    const res = await s3.send(
      new DeleteObjectsCommand({ Bucket: BUCKETS.images, Delete: { Objects: [{ Key: present }, { Key: missing }] } }),
    );
    expect(res.Errors ?? []).toEqual([]);
    expect(res.Deleted?.map((d) => d.Key).sort()).toEqual([present, missing].sort());
    expect((await webGet(`/${present}`, storage.imgHost)).status).toBe(404);
  });
});

describe('uploads bucket rules applied by the API at startup', () => {
  it('accepts the one-day expiry rule', async () => {
    await s3.send(
      new PutBucketLifecycleConfigurationCommand({
        Bucket: BUCKETS.uploads,
        LifecycleConfiguration: {
          Rules: [{ ID: 'expire-raw-uploads', Status: 'Enabled', Filter: { Prefix: '' }, Expiration: { Days: 1 } }],
        },
      }),
    );
    const { Rules } = await s3.send(new GetBucketLifecycleConfigurationCommand({ Bucket: BUCKETS.uploads }));
    expect(Rules).toHaveLength(1);
    expect(Rules?.[0]?.Expiration?.Days).toBe(1);
  });

  it('accepts the CORS rule and answers the browser preflight only for the web origin', async () => {
    await s3.send(
      new PutBucketCorsCommand({
        Bucket: BUCKETS.uploads,
        CORSConfiguration: {
          CORSRules: [{ AllowedOrigins: [WEB_ORIGIN], AllowedMethods: ['POST'], AllowedHeaders: ['*'], MaxAgeSeconds: 3600 }],
        },
      }),
    );
    const { CORSRules } = await s3.send(new GetBucketCorsCommand({ Bucket: BUCKETS.uploads }));
    expect(CORSRules?.[0]?.AllowedOrigins).toEqual([WEB_ORIGIN]);

    const preflight = (origin: string) =>
      fetch(`${storage.s3Endpoint}/${BUCKETS.uploads}`, {
        method: 'OPTIONS',
        headers: { Origin: origin, 'Access-Control-Request-Method': 'POST' },
      });
    const ok = await preflight(WEB_ORIGIN);
    expect(ok.status).toBe(200);
    expect(ok.headers.get('access-control-allow-origin')).toBe(WEB_ORIGIN);
    expect(ok.headers.get('access-control-allow-methods')).toBe('POST');

    // Any other origin fails the preflight, so the browser never sends the upload. (Garage adds
    // "Access-Control-Allow-Origin: *" to error responses so pages can read S3 errors; a preflight
    // that isn't 2xx still fails whatever its headers say.)
    const other = await preflight('https://evil.example');
    expect(other.status).toBe(403);
    expect(await other.text()).toContain('This CORS request is not allowed');
  });
});

describe('presigned POST uploads', () => {
  /** Signs a slot the way the API does: with a client whose endpoint is the public upload hostname. */
  async function issueSlot(contentType = 'image/jpeg', expiresSeconds = 900) {
    const publicS3 = new S3Client({
      endpoint: PUBLIC_UPLOAD_ENDPOINT,
      region: S3_REGION,
      forcePathStyle: true,
      credentials: { accessKeyId: storage.accessKeyId, secretAccessKey: storage.secretAccessKey },
    });
    const key = `${randomUUID()}/${randomUUID()}`;
    const post = await createPresignedPost(publicS3, {
      Bucket: BUCKETS.uploads,
      Key: key,
      Conditions: [
        ['content-length-range', 1, UPLOAD_MAX_BYTES],
        ['eq', '$Content-Type', contentType],
      ],
      Fields: { 'Content-Type': contentType },
      Expires: expiresSeconds,
    });
    publicS3.destroy();
    return { key, ...post };
  }

  /** Posts the form the way the browser does: every signed field, then the file last, straight to Garage. */
  function upload(fields: Record<string, string>, file: Buffer, contentType = 'image/jpeg') {
    const form = new FormData();
    for (const [name, value] of Object.entries(fields)) form.append(name, value);
    form.append('file', new Blob([new Uint8Array(file)], { type: contentType }));
    return fetch(`${storage.s3Endpoint}/${BUCKETS.uploads}`, { method: 'POST', body: form });
  }

  /** Garage refuses a broken policy with 400 where AWS would say 403; either way nothing is stored. */
  function expectRefused(res: Response) {
    expect(res.ok).toBe(false);
    expect([400, 403]).toContain(res.status);
  }

  async function stored(key: string): Promise<Buffer | undefined> {
    try {
      const res = await s3.send(new GetObjectCommand({ Bucket: BUCKETS.uploads, Key: key }));
      return Buffer.from(await res.Body!.transformToByteArray());
    } catch {
      return undefined;
    }
  }

  it('accepts an upload signed for the public hostname but received directly, as through the tunnel', async () => {
    const slot = await issueSlot();
    expect(slot.url).toBe(`${PUBLIC_UPLOAD_ENDPOINT}/${BUCKETS.uploads}`);
    const res = await upload(slot.fields, JPEG);
    expect(res.status).toBeLessThan(300);
    expect(await stored(slot.key)).toEqual(JPEG);
  });

  it('accepts a file of exactly 3 MB', async () => {
    const slot = await issueSlot();
    const res = await upload(slot.fields, Buffer.alloc(UPLOAD_MAX_BYTES, 1));
    expect(res.status).toBeLessThan(300);
  });

  it('rejects a file over 3 MB and stores nothing', async () => {
    const slot = await issueSlot();
    const res = await upload(slot.fields, Buffer.alloc(UPLOAD_MAX_BYTES + 1, 1));
    expectRefused(res);
    expect(await stored(slot.key)).toBeUndefined();
  });

  it('rejects an empty file', async () => {
    const slot = await issueSlot();
    const res = await upload(slot.fields, Buffer.alloc(0));
    expectRefused(res);
    expect(await stored(slot.key)).toBeUndefined();
  });

  it('rejects a Content-Type other than the one signed', async () => {
    const slot = await issueSlot('image/jpeg');
    const res = await upload({ ...slot.fields, 'Content-Type': 'text/html' }, JPEG, 'text/html');
    expectRefused(res);
    expect(await stored(slot.key)).toBeUndefined();
  });

  it('rejects a key other than the one signed', async () => {
    const slot = await issueSlot();
    const otherKey = `${randomUUID()}/${randomUUID()}`;
    const res = await upload({ ...slot.fields, key: otherKey }, JPEG);
    expectRefused(res);
    expect(await stored(otherKey)).toBeUndefined();
  });

  it('rejects an expired slot', async () => {
    const slot = await issueSlot('image/jpeg', 1);
    await new Promise((r) => setTimeout(r, 2500));
    const res = await upload(slot.fields, JPEG);
    expectRefused(res);
    expect(await stored(slot.key)).toBeUndefined();
  });
});

describe('public images through the website endpoint', () => {
  it('serves listing images and profile photos for the CDN hostname', async () => {
    const full = `items/${randomUUID()}/${randomUUID()}-full.webp`;
    const avatar = `avatars/${randomUUID()}.webp`;
    await putImage(full);
    await putImage(avatar);
    for (const key of [full, avatar]) {
      const res = await webGet(`/${key}`, storage.imgHost);
      expect(res.status).toBe(200);
      expect(res.contentType).toBe('image/webp');
      expect(res.body).toEqual(JPEG);
    }
  });

  it('never lists the bucket', async () => {
    await putImage(`items/${randomUUID()}/${randomUUID()}-thumb.webp`);
    for (const path of ['/', '/items/', '/items', '/?list-type=2']) {
      const res = await webGet(path, storage.imgHost);
      expect(res.status, path).toBe(404);
      expect(res.body.toString()).not.toContain('-thumb.webp');
    }
  });

  it('never serves raw uploads', async () => {
    const key = `${randomUUID()}/${randomUUID()}`;
    await s3.send(new PutObjectCommand({ Bucket: BUCKETS.uploads, Key: key, Body: JPEG }));
    expect((await webGet(`/${key}`, BUCKETS.uploads)).status).toBe(404);
    expect((await webGet(`/${key}`, `${BUCKETS.uploads}.web.internal`)).status).toBe(404);
    expect((await webGet(`/${key}`, storage.imgHost)).status).toBe(404);
  });

  it('serves nothing for other hostnames', async () => {
    const key = `items/${randomUUID()}/${randomUUID()}-full.webp`;
    await putImage(key);
    expect((await webGet(`/${key}`, 'img.evil.example')).status).toBe(404);
  });

  it('gives anonymous S3 API requests nothing', async () => {
    const key = `items/${randomUUID()}/${randomUUID()}-full.webp`;
    await putImage(key);
    expect((await fetch(`${storage.s3Endpoint}/${BUCKETS.images}/${key}`)).status).toBe(403);
    expect((await fetch(`${storage.s3Endpoint}/${BUCKETS.images}?list-type=2`)).status).toBe(403);
    expect((await fetch(`${storage.s3Endpoint}/${BUCKETS.uploads}?list-type=2`)).status).toBe(403);
  });
});
