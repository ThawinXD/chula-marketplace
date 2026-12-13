import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadBucketCommand,
  ListObjectsV2Command,
  PutBucketCorsCommand,
  PutBucketLifecycleConfigurationCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { BUCKETS } from '@chula-marketplace/storage';
import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import type { Config } from '../../common/config.ts';
import { CONFIG } from '../../common/tokens.ts';

const S3_HEALTH_TIMEOUT_MS = 2_000;
const S3_REQUEST_TIMEOUT_MS = 10_000;
const S3_LIST_TIMEOUT_MS = 30_000;

export type StorageBucket = (typeof BUCKETS)[keyof typeof BUCKETS];

export interface ListedObject {
  key: string;
  lastModified: Date;
}

export interface PresignPostParams {
  key: string;
  contentType: string;
  maxBytes: number;
  expiresSeconds: number;
}

export interface PresignedPostResult {
  url: string;
  fields: Record<string, string>;
}

/**
 * Dual-client S3 adapter for Garage:
 * - `s3` talks to Garage over the internal network for object reads, writes, deletes and checks.
 * - `publicS3` signs browser presigned POST policies for the public upload hostname and never sends requests.
 */
@Injectable()
export class StorageAdapter implements OnModuleDestroy {
  private readonly s3: S3Client;
  private readonly publicS3: S3Client;

  constructor(@Inject(CONFIG) private readonly config: Config) {
    const shared = {
      region: config.S3_REGION,
      forcePathStyle: true,
      credentials: {
        accessKeyId: config.S3_ACCESS_KEY_ID,
        secretAccessKey: config.S3_SECRET_ACCESS_KEY,
      },
    };
    this.s3 = new S3Client({ ...shared, endpoint: config.S3_INTERNAL_ENDPOINT });
    this.publicS3 = new S3Client({ ...shared, endpoint: config.S3_PUBLIC_UPLOAD_ENDPOINT });
  }

  onModuleDestroy(): void {
    this.s3.destroy();
    this.publicS3.destroy();
  }

  /**
   * Startup check: verifies both buckets exist and keeps the uploads lifecycle (1-day expiry)
   * and CORS rule (web origin POST) in sync with configuration.
   */
  async ensureStorage(): Promise<void> {
    await this.s3.send(new HeadBucketCommand({ Bucket: BUCKETS.uploads }), {
      abortSignal: AbortSignal.timeout(S3_REQUEST_TIMEOUT_MS),
    });
    await this.s3.send(new HeadBucketCommand({ Bucket: BUCKETS.images }), {
      abortSignal: AbortSignal.timeout(S3_REQUEST_TIMEOUT_MS),
    });

    await this.s3.send(
      new PutBucketLifecycleConfigurationCommand({
        Bucket: BUCKETS.uploads,
        LifecycleConfiguration: {
          Rules: [
            {
              ID: 'expire-raw-uploads',
              Status: 'Enabled',
              Filter: { Prefix: '' },
              Expiration: { Days: 1 },
            },
          ],
        },
      }),
      { abortSignal: AbortSignal.timeout(S3_REQUEST_TIMEOUT_MS) },
    );

    await this.s3.send(
      new PutBucketCorsCommand({
        Bucket: BUCKETS.uploads,
        CORSConfiguration: {
          CORSRules: [
            {
              AllowedOrigins: [new URL(this.config.WEB_BASE_URL).origin],
              AllowedMethods: ['POST'],
              AllowedHeaders: ['*'],
              MaxAgeSeconds: 3600,
            },
          ],
        },
      }),
      { abortSignal: AbortSignal.timeout(S3_REQUEST_TIMEOUT_MS) },
    );
  }

  async isHealthy(): Promise<boolean> {
    try {
      await Promise.all([
        this.s3.send(
          new HeadBucketCommand({ Bucket: BUCKETS.uploads }),
          { abortSignal: AbortSignal.timeout(S3_HEALTH_TIMEOUT_MS) },
        ),
        this.s3.send(
          new HeadBucketCommand({ Bucket: BUCKETS.images }),
          { abortSignal: AbortSignal.timeout(S3_HEALTH_TIMEOUT_MS) },
        ),
      ]);
      return true;
    } catch {
      return false;
    }
  }

  async presignPost(params: PresignPostParams): Promise<PresignedPostResult> {
    const post = await createPresignedPost(this.publicS3, {
      Bucket: BUCKETS.uploads,
      Key: params.key,
      Conditions: [
        ['content-length-range', 1, params.maxBytes],
        ['eq', '$Content-Type', params.contentType],
      ],
      Fields: { 'Content-Type': params.contentType },
      Expires: params.expiresSeconds,
    });
    return { url: post.url, fields: post.fields };
  }

  /**
   * Fetches an object into a Buffer, returning `null` when the object is missing or
   * exceeds `maxBytes` (checking `Content-Length` first and streaming within the cap).
   */
  async getBuffer(bucket: StorageBucket, key: string, maxBytes?: number): Promise<Buffer | null> {
    try {
      const response = await this.s3.send(
        new GetObjectCommand({ Bucket: bucket, Key: key }),
        { abortSignal: AbortSignal.timeout(S3_REQUEST_TIMEOUT_MS) },
      );
      if (!response.Body) return null;
      if (maxBytes !== undefined) {
        if (response.ContentLength !== undefined && response.ContentLength > maxBytes) {
          await closeUnreadBody(response.Body);
          return null;
        }
        if (isAsyncIterableBody(response.Body)) {
          return await readBoundedBytes(response.Body, maxBytes);
        }
      }
      const bytes = await response.Body.transformToByteArray();
      if (maxBytes !== undefined && bytes.byteLength > maxBytes) {
        return null;
      }
      return Buffer.from(bytes);
    } catch (error) {
      if (isNotFoundS3Error(error)) return null;
      throw error;
    }
  }

  async put(bucket: StorageBucket, key: string, body: Buffer, contentType: string): Promise<void> {
    await this.s3.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
      }),
      { abortSignal: AbortSignal.timeout(S3_REQUEST_TIMEOUT_MS) },
    );
  }

  /** Deletes keys from a bucket. Missing keys count as success. Returns keys that failed to delete. */
  async deleteMany(bucket: StorageBucket, keys: readonly string[]): Promise<string[]> {
    if (keys.length === 0) return [];
    const failed: string[] = [];
    for (let i = 0; i < keys.length; i += 1000) {
      const slice = keys.slice(i, i + 1000);
      const res = await this.s3.send(
        new DeleteObjectsCommand({
          Bucket: bucket,
          Delete: { Objects: slice.map((Key) => ({ Key })), Quiet: true },
        }),
        { abortSignal: AbortSignal.timeout(S3_REQUEST_TIMEOUT_MS) },
      );
      for (const err of res.Errors ?? []) {
        if (err.Key && err.Code !== 'NoSuchKey') {
          failed.push(err.Key);
        }
      }
    }
    return failed;
  }

  async list(bucket: StorageBucket, prefix: string): Promise<ListedObject[]> {
    const out: ListedObject[] = [];
    let token: string | undefined;
    do {
      const res = await this.s3.send(
        new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token }),
        { abortSignal: AbortSignal.timeout(S3_LIST_TIMEOUT_MS) },
      );
      for (const item of res.Contents ?? []) {
        if (item.Key) {
          out.push({ key: item.Key, lastModified: item.LastModified ?? new Date() });
        }
      }
      token = res.IsTruncated ? res.NextContinuationToken : undefined;
    } while (token);
    return out;
  }
}

function isAsyncIterableBody(body: unknown): body is AsyncIterable<unknown> {
  return (
    typeof body === 'object' &&
    body !== null &&
    Symbol.asyncIterator in body &&
    typeof (body as Record<symbol, unknown>)[Symbol.asyncIterator] === 'function'
  );
}

async function closeUnreadBody(body: unknown): Promise<void> {
  if (typeof body !== 'object' || body === null) return;
  if ('destroy' in body && typeof body.destroy === 'function') {
    (body as { destroy: () => void }).destroy();
  } else if ('cancel' in body && typeof body.cancel === 'function') {
    await (body as { cancel: () => Promise<unknown> }).cancel();
  }
}

async function readBoundedBytes(
  body: AsyncIterable<unknown>,
  maxBytes: number,
): Promise<Buffer | null> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const raw of body) {
    const chunk =
      typeof raw === 'string'
        ? Buffer.from(raw)
        : Buffer.isBuffer(raw)
          ? raw
          : raw instanceof Uint8Array
            ? Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength)
            : null;
    if (!chunk) {
      await closeUnreadBody(body);
      return null;
    }
    total += chunk.byteLength;
    if (total > maxBytes) {
      await closeUnreadBody(body);
      return null;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, total);
}

function isNotFoundS3Error(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const err = error as { name?: string; Code?: string; $metadata?: { httpStatusCode?: number } };
  return (
    err.name === 'NoSuchKey' ||
    err.Code === 'NoSuchKey' ||
    err.name === 'NotFound' ||
    err.$metadata?.httpStatusCode === 404
  );
}
