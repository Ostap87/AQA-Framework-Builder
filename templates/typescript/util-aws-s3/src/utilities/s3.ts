import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import type { S3ClientConfig } from '@aws-sdk/client-s3';

/**
 * Client settings from the environment. `S3_REGION` overrides the region; without it the AWS SDK finds the region
 * itself (`AWS_REGION`, a profile in `~/.aws/config`). For an S3-compatible server instead of AWS, `S3_ENDPOINT`
 * selects it with path-style addresses and the region defaults to `AWS_REGION` or `us-east-1`. The keys come from the
 * AWS default chain (`AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`, a profile, SSO or a role).
 */
export function s3Config(environment: NodeJS.ProcessEnv = process.env): S3ClientConfig {
  const endpoint = environment['S3_ENDPOINT'];
  const region = environment['S3_REGION'] ?? (endpoint ? (environment['AWS_REGION'] ?? 'us-east-1') : undefined);
  return {
    ...(region ? { region } : {}),
    ...(endpoint ? { endpoint, forcePathStyle: true } : {}),
  };
}

export function s3Client(config: S3ClientConfig = s3Config()): S3Client {
  return new S3Client(config);
}

export async function putText(
  client: S3Client,
  bucket: string,
  key: string,
  text: string,
  contentType = 'text/plain; charset=utf-8',
): Promise<void> {
  await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: text, ContentType: contentType }));
}

export async function getText(client: S3Client, bucket: string, key: string): Promise<string> {
  const object = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  if (!object.Body) throw new Error(`s3://${bucket}/${key} has no body`);
  return object.Body.transformToString();
}

/** Every key under `prefix`, page by page (S3 returns at most 1000 per request). */
export async function listKeys(client: S3Client, bucket: string, prefix = ''): Promise<string[]> {
  const keys: string[] = [];
  let token: string | undefined;
  do {
    const page = await client.send(
      new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token }),
    );
    for (const object of page.Contents ?? []) if (object.Key) keys.push(object.Key);
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
  return keys;
}

export async function deleteObject(client: S3Client, bucket: string, key: string): Promise<void> {
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}
