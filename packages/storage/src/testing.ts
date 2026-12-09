// Exported as @chula-marketplace/storage/testing, so the API's integration tests run against the
// same Garage version and setup as production.
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { S3Client } from '@aws-sdk/client-s3';
import { GenericContainer, Wait, type StartedTestContainer } from 'testcontainers';
import { S3_REGION, setupGarage, type GarageCli } from './setup.ts';

/** Keep in step with the image tag in the dev docker-compose.yml and production compose. */
export const GARAGE_IMAGE = 'dxflrs/garage:v2.6.0';

const garageToml = path.resolve(import.meta.dirname, '..', 'garage.toml');

export interface TestStorage {
  container: StartedTestContainer;
  /** S3 API, like http://garage:3900 inside the server network. */
  s3Endpoint: string;
  /** Website endpoint, like https://img.<domain> behind the CDN. Send `Host: imgHost`. */
  webEndpoint: string;
  imgHost: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** An S3 client configured the way the API's is. */
  s3(): S3Client;
  /** Runs a `garage` CLI command in the container. */
  garage: GarageCli;
}

export async function startStorage(): Promise<TestStorage> {
  const container = await new GenericContainer(GARAGE_IMAGE)
    .withCopyFilesToContainer([{ source: garageToml, target: '/etc/garage.toml' }])
    .withEnvironment({ GARAGE_RPC_SECRET: randomBytes(32).toString('hex') })
    .withExposedPorts(3900, 3902)
    // Any HTTP answer from the S3 port (an anonymous request gets 403) means Garage is up.
    .withWaitStrategy(Wait.forHttp('/', 3900).forStatusCodeMatching((status) => status > 0))
    .start();

  const garage: GarageCli = async (args) => {
    const result = await container.exec(['/garage', ...args], { env: { RUST_LOG: 'warn' } });
    if (result.exitCode !== 0) {
      throw new Error(`garage ${args.join(' ')} failed (${result.exitCode}):\n${result.stderr || result.output}`);
    }
    return result.stdout;
  };

  const storage: TestStorage = {
    container,
    s3Endpoint: `http://${container.getHost()}:${container.getMappedPort(3900)}`,
    webEndpoint: `http://${container.getHost()}:${container.getMappedPort(3902)}`,
    imgHost: 'img.test.internal',
    accessKeyId: `GK${randomBytes(12).toString('hex')}`,
    secretAccessKey: randomBytes(32).toString('hex'),
    s3() {
      return new S3Client({
        endpoint: storage.s3Endpoint,
        region: S3_REGION,
        forcePathStyle: true,
        credentials: { accessKeyId: storage.accessKeyId, secretAccessKey: storage.secretAccessKey },
      });
    },
    garage,
  };

  await setupGarage(garage, {
    accessKeyId: storage.accessKeyId,
    secretAccessKey: storage.secretAccessKey,
    imgHost: storage.imgHost,
    capacity: '1G',
  });
  return storage;
}
