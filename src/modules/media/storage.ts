import {
  CreateBucketCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import { env } from "@/lib/env";

/**
 * Object storage access, isolated here so nothing else knows whether the
 * backend is MinIO (local) or any S3-compatible store (production). Objects
 * are private; every read goes through a short-lived signed URL.
 */

let client: S3Client | null = null;
let bucketReady = false;

function requireConfig(): { endpoint: string; accessKey: string; secretKey: string } {
  if (!env.S3_ENDPOINT || !env.S3_ACCESS_KEY || !env.S3_SECRET_KEY) {
    throw new Error(
      "Object storage is not configured (S3_ENDPOINT / S3_ACCESS_KEY / S3_SECRET_KEY)",
    );
  }
  return {
    endpoint: env.S3_ENDPOINT,
    accessKey: env.S3_ACCESS_KEY,
    secretKey: env.S3_SECRET_KEY,
  };
}

function getClient(): S3Client {
  if (!client) {
    const config = requireConfig();
    client = new S3Client({
      region: env.S3_REGION,
      endpoint: config.endpoint,
      // MinIO and most self-hosted stores require path-style addressing.
      forcePathStyle: true,
      credentials: {
        accessKeyId: config.accessKey,
        secretAccessKey: config.secretKey,
      },
    });
  }
  return client;
}

async function ensureBucket(): Promise<void> {
  if (bucketReady) {
    return;
  }
  const s3 = getClient();
  try {
    await s3.send(new HeadBucketCommand({ Bucket: env.S3_BUCKET }));
  } catch {
    await s3.send(new CreateBucketCommand({ Bucket: env.S3_BUCKET }));
  }
  bucketReady = true;
}

export async function putObject(
  key: string,
  body: Buffer,
  contentType: string,
): Promise<void> {
  await ensureBucket();
  await getClient().send(
    new PutObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: key,
      Body: body,
      ContentType: contentType,
    }),
  );
}

/** Full object download — used by the static export to inline images. */
export async function getObjectBytes(key: string): Promise<Buffer> {
  await ensureBucket();
  const result = await getClient().send(
    new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: key }),
  );
  if (!result.Body) {
    throw new Error(`Object ${key} has no body`);
  }
  return Buffer.from(await result.Body.transformToByteArray());
}

const SIGNED_URL_TTL_SECONDS = 60 * 60; // 1 hour

export async function signedGetUrl(key: string): Promise<string> {
  await ensureBucket();
  return getSignedUrl(
    getClient(),
    new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: key }),
    { expiresIn: SIGNED_URL_TTL_SECONDS },
  );
}
