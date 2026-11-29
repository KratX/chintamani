import crypto from 'crypto';
import type { AppEnv } from '../lib/env.ts';

/**
 * CHINTAMANI Media & Private File Adapters (Master Blueprint v3.3 — Zero-Card Free Tier):
 * 1. ImageKit Public Media: server-signed HMAC-SHA1 upload authentication + responsive CDN URL transforms.
 * 2. Backblaze B2 Private S3: server-signed AWS Signature Version 4 short-lived presigned URLs
 *    strictly restricted to allowed private namespaces (`invoices/`, `support/`, `exports/`).
 *
 * Security invariants:
 * - Private keys (`IMAGEKIT_PRIVATE_KEY`, `B2_SECRET_ACCESS_KEY`) stay strictly on the server.
 * - Object keys reject `..`, null bytes, leading slashes, and unapproved prefixes.
 * - Presigned URLs cap expiry at 300 seconds (5 minutes).
 */

export const ALLOWED_B2_PRIVATE_PREFIXES = ['invoices/', 'support/', 'exports/'] as const;
export type AllowedPrivatePrefix = (typeof ALLOWED_B2_PRIVATE_PREFIXES)[number];

export interface ImageKitConfig {
  publicKey?: string;
  privateKey?: string;
  urlEndpoint?: string;
}

export interface B2PrivateConfig {
  endpoint?: string;
  region?: string;
  bucketName?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
}

export interface ImageKitUploadAuth {
  token: string;
  expire: number;
  signature: string;
  publicKey: string;
  urlEndpoint: string;
  folder: string;
}

export function isImageKitConfigured(config: ImageKitConfig): boolean {
  return Boolean(config.publicKey && config.privateKey && config.urlEndpoint);
}

export function isB2Configured(config: B2PrivateConfig): boolean {
  return Boolean(
    config.endpoint &&
      config.region &&
      config.bucketName &&
      config.accessKeyId &&
      config.secretAccessKey,
  );
}

/**
 * Generates an ImageKit client-upload HMAC-SHA1 signature on the server.
 * Folder is strictly confined to `/chintamani/products/` or `/chintamani/editorial/`.
 */
export function createImageKitUploadSignature(
  config: ImageKitConfig,
  options: {
    folder?: '/chintamani/products' | '/chintamani/editorial';
    ttlSeconds?: number;
    token?: string;
    nowEpochSeconds?: number;
  } = {},
): ImageKitUploadAuth {
  if (!config.publicKey || !config.privateKey || !config.urlEndpoint) {
    throw new Error('ImageKit is not configured. Set IMAGEKIT_PUBLIC_KEY, IMAGEKIT_PRIVATE_KEY, and IMAGEKIT_URL_ENDPOINT.');
  }

  const folder = options.folder ?? '/chintamani/products';
  const ttlSeconds = Math.min(Math.max(60, options.ttlSeconds ?? 300), 600);
  const nowSec = options.nowEpochSeconds ?? Math.floor(Date.now() / 1000);
  const expire = nowSec + ttlSeconds;
  const token = options.token ?? crypto.randomBytes(16).toString('hex');

  const signature = crypto
    .createHmac('sha1', config.privateKey)
    .update(`${token}${expire}`)
    .digest('hex');

  return {
    token,
    expire,
    signature,
    publicKey: config.publicKey,
    urlEndpoint: config.urlEndpoint.replace(/\/+$/, ''),
    folder,
  };
}

/**
 * Builds an optimized ImageKit CDN URL (auto WebP/AVIF, bounded width & quality).
 */
export function buildImageKitTransformedUrl(
  urlEndpoint: string,
  assetPath: string,
  options: { width?: number; quality?: number } = {},
): string {
  const parsed = new URL(urlEndpoint);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('ImageKit endpoint must use http or https protocol.');
  }
  const cleanAsset = assetPath.replace(/^\/+/, '');
  if (cleanAsset.includes('..') || cleanAsset.includes('\0')) {
    throw new Error('Invalid ImageKit asset path.');
  }

  const width = Math.min(Math.max(120, Math.round(options.width ?? 900)), 2400);
  const quality = Math.min(Math.max(50, Math.round(options.quality ?? 82)), 95);
  const base = urlEndpoint.replace(/\/+$/, '');

  return `${base}/tr:w-${width},q-${quality},f-auto/${cleanAsset}`;
}

/**
 * Strictly validates private Backblaze B2 object keys against traversal and prefix escape.
 */
export function validatePrivateObjectKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (!trimmed || trimmed.startsWith('/') || trimmed.includes('\\') || trimmed.includes('\0')) {
    throw new Error('Private object key must be a clean relative path.');
  }

  const segments = trimmed.split('/');
  if (segments.some((seg) => seg === '' || seg === '.' || seg === '..')) {
    throw new Error('Private object key contains forbidden path traversal segments.');
  }

  if (!/^[a-zA-Z0-9._/-]+$/.test(trimmed)) {
    throw new Error('Private object key contains unsupported characters.');
  }

  const hasAllowedPrefix = ALLOWED_B2_PRIVATE_PREFIXES.some((prefix) => trimmed.startsWith(prefix));
  if (!hasAllowedPrefix) {
    throw new Error(
      `Private object key must start with one of: ${ALLOWED_B2_PRIVATE_PREFIXES.join(', ')}`,
    );
  }

  return trimmed;
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function sha256Hex(data: string): string {
  return crypto.createHash('sha256').update(data, 'utf8').digest('hex');
}

function encodeS3UriPath(pathStr: string): string {
  return pathStr
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

/**
 * Generates an AWS Signature Version 4 presigned GET or PUT URL for Backblaze B2 Private S3.
 * Pure Node `crypto` implementation — zero AWS SDK bloat, capped at 300s expiry.
 */
export function createB2PresignedUrl(
  config: B2PrivateConfig,
  params: {
    method: 'GET' | 'PUT';
    objectKey: string;
    expiresInSeconds?: number;
    now?: Date;
  },
): { url: string; method: 'GET' | 'PUT'; objectKey: string; expiresInSeconds: number } {
  if (
    !config.endpoint ||
    !config.region ||
    !config.bucketName ||
    !config.accessKeyId ||
    !config.secretAccessKey
  ) {
    throw new Error(
      'Backblaze B2 private storage is not configured. Set B2_S3_ENDPOINT, B2_S3_REGION, B2_BUCKET_NAME, B2_ACCESS_KEY_ID, and B2_SECRET_ACCESS_KEY.',
    );
  }

  const objectKey = validatePrivateObjectKey(params.objectKey);
  const expiresInSeconds = Math.min(Math.max(30, Math.round(params.expiresInSeconds ?? 180)), 300);

  const endpointUrl = new URL(config.endpoint);
  if (endpointUrl.protocol !== 'https:' && endpointUrl.protocol !== 'http:') {
    throw new Error('B2_S3_ENDPOINT must be a valid http/https URL.');
  }

  const now = params.now ?? new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, ''); // YYYYMMDDTHHMMSSZ
  const dateStamp = amzDate.slice(0, 8);
  const credentialScope = `${dateStamp}/${config.region}/s3/aws4_request`;

  const canonicalUri = `/${encodeURIComponent(config.bucketName)}/${encodeS3UriPath(objectKey)}`;

  const queryParams: Array<[string, string]> = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${config.accessKeyId}/${credentialScope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(expiresInSeconds)],
    ['X-Amz-SignedHeaders', 'host'],
  ];

  const canonicalQueryString = queryParams
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .sort()
    .join('&');

  const canonicalHeaders = `host:${endpointUrl.host}\n`;
  const canonicalRequest = [
    params.method,
    canonicalUri,
    canonicalQueryString,
    canonicalHeaders,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${config.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, config.region);
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

  const baseOrigin = `${endpointUrl.protocol}//${endpointUrl.host}`;
  const url = `${baseOrigin}${canonicalUri}?${canonicalQueryString}&X-Amz-Signature=${signature}`;

  return {
    url,
    method: params.method,
    objectKey,
    expiresInSeconds,
  };
}

export function getMediaAdaptersFromEnv(env: AppEnv) {
  const imageKit: ImageKitConfig = {
    publicKey: env.IMAGEKIT_PUBLIC_KEY,
    privateKey: env.IMAGEKIT_PRIVATE_KEY,
    urlEndpoint: env.IMAGEKIT_URL_ENDPOINT,
  };
  const b2: B2PrivateConfig = {
    endpoint: env.B2_S3_ENDPOINT,
    region: env.B2_S3_REGION,
    bucketName: env.B2_BUCKET_NAME,
    accessKeyId: env.B2_ACCESS_KEY_ID,
    secretAccessKey: env.B2_SECRET_ACCESS_KEY,
  };

  return {
    imageKit,
    b2,
    status: {
      imageKitConfigured: isImageKitConfigured(imageKit),
      imageKitUrlEndpoint: env.IMAGEKIT_URL_ENDPOINT ? new URL(env.IMAGEKIT_URL_ENDPOINT).origin : null,
      b2Configured: isB2Configured(b2),
      b2BucketName: env.B2_BUCKET_NAME ?? null,
    },
  };
}
