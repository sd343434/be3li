import type { UPLOAD_MIME_TYPES } from '@be3li/shared';

/** Reels: up to two minutes, and a size that fits a phone video of that length. */
export const VIDEO_MAX_SECONDS = 120;
export const VIDEO_MAX_BYTES = 100 * 1024 * 1024;

/** Same limit the apps check before uploading (UPLOAD_MAX_BYTES in @be3li/shared). */
export const UPLOAD_MAX_BYTES = 8 * 1024 * 1024;

export type AllowedMime = (typeof UPLOAD_MIME_TYPES)[number];

/**
 * Works out the real file type from its first bytes. The name and the type the
 * client claims are never trusted.
 */
export function sniffMime(data: Buffer): AllowedMime | null {
  if (data.length < 12) return null;
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return 'image/jpeg';
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (data.toString('latin1', 0, 5) === '%PDF-') return 'application/pdf';
  return null;
}

export const EXTENSIONS: Record<AllowedMime, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};
