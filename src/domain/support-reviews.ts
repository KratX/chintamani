/**
 * Stage 9 — Pure Domain Logic for Support Ticket Private Photo Validation
 * and Verified-Purchase Product Review Aggregates.
 */

export const SUPPORT_TICKET_CATEGORIES = [
  'transit_damage',
  'missing_item',
  'backorder_inquiry',
  'gst_invoice_query',
  'general_craft_care',
] as const;

export type SupportTicketCategory = (typeof SUPPORT_TICKET_CATEGORIES)[number];

export const SUPPORT_TICKET_STATUSES = [
  'open',
  'awaiting_customer',
  'resolved',
  'closed',
] as const;

export type SupportTicketStatus = (typeof SUPPORT_TICKET_STATUSES)[number];

export const ALLOWED_SUPPORT_IMAGE_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export type AllowedSupportImageMime = (typeof ALLOWED_SUPPORT_IMAGE_MIMES)[number];

export const MAX_SUPPORT_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_ATTACHMENTS_PER_TICKET = 4;

export interface ImageValidationResult {
  valid: boolean;
  detectedMime?: AllowedSupportImageMime;
  extension?: 'jpg' | 'png' | 'webp';
  error?: string;
}

/**
 * Verifies image MIME allowlist, byte budget, and actual binary magic bytes.
 * Strictly blocks SVG, HTML, scripts, PDFs, and disguised extensions.
 */
export function validateUploadedImageBytes(input: {
  declaredMimeType: string;
  buffer: Buffer;
}): ImageValidationResult {
  const mime = input.declaredMimeType.trim().toLowerCase();
  if (!(ALLOWED_SUPPORT_IMAGE_MIMES as readonly string[]).includes(mime)) {
    return {
      valid: false,
      error:
        'Only JPEG, PNG, or WebP evidence photos are accepted (SVG, PDF, and HTML uploads are blocked).',
    };
  }

  if (input.buffer.length === 0) {
    return { valid: false, error: 'Uploaded image file is empty.' };
  }

  if (input.buffer.length > MAX_SUPPORT_PHOTO_BYTES) {
    return {
      valid: false,
      error: 'Evidence photos must be 5 MB or smaller.',
    };
  }

  // Reject any payload that begins with SVG / XML / HTML signatures even if mislabeled
  const headText = input.buffer.subarray(0, 64).toString('utf8').trimStart().toLowerCase();
  if (
    headText.startsWith('<svg') ||
    headText.startsWith('<?xml') ||
    headText.startsWith('<!doctype') ||
    headText.startsWith('<html') ||
    headText.startsWith('<script')
  ) {
    return {
      valid: false,
      error: 'Executable or vector markup uploads (SVG/HTML/XML) are strictly prohibited.',
    };
  }

  const buf = input.buffer;
  const isJpeg = buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng =
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a;
  const isWebp =
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP';

  if (mime === 'image/jpeg' && isJpeg) {
    return { valid: true, detectedMime: 'image/jpeg', extension: 'jpg' };
  }
  if (mime === 'image/png' && isPng) {
    return { valid: true, detectedMime: 'image/png', extension: 'png' };
  }
  if (mime === 'image/webp' && isWebp) {
    return { valid: true, detectedMime: 'image/webp', extension: 'webp' };
  }

  return {
    valid: false,
    error: 'File binary signature does not match the declared JPEG, PNG, or WebP format.',
  };
}

export function sanitizeDisplayFilename(raw: string): string {
  const base = raw.split(/[/\\]/).pop() ?? 'evidence-photo';
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 96);
  return cleaned || 'evidence-photo';
}

export type ReviewModerationStatus = 'pending_moderation' | 'approved' | 'rejected';

export interface ReviewAggregateSummary {
  totalApproved: number;
  averageRating: number | null;
  distribution: {
    1: number;
    2: number;
    3: number;
    4: number;
    5: number;
  };
}

/**
 * Computes honest rating summary strictly from approved verified-purchase reviews.
 * Zero approved reviews yields `averageRating: null` (never fabricated 5.0 stars).
 */
export function computeReviewAggregate(
  reviews: ReadonlyArray<{ rating: number; status: ReviewModerationStatus }>,
): ReviewAggregateSummary {
  const distribution: ReviewAggregateSummary['distribution'] = {
    1: 0,
    2: 0,
    3: 0,
    4: 0,
    5: 0,
  };

  let totalApproved = 0;
  let sum = 0;

  for (const r of reviews) {
    if (r.status !== 'approved') continue;
    const clamped = Math.min(5, Math.max(1, Math.round(r.rating))) as 1 | 2 | 3 | 4 | 5;
    distribution[clamped] += 1;
    totalApproved += 1;
    sum += clamped;
  }

  return {
    totalApproved,
    averageRating: totalApproved > 0 ? Math.round((sum / totalApproved) * 10) / 10 : null,
    distribution,
  };
}

export function formatTicketCategoryLabel(category: SupportTicketCategory): string {
  switch (category) {
    case 'transit_damage':
      return 'Transit Damage Claim';
    case 'missing_item':
      return 'Missing Box Item';
    case 'backorder_inquiry':
      return 'Backorder Dispatch Inquiry';
    case 'gst_invoice_query':
      return 'Invoice / GST Query';
    case 'general_craft_care':
      return 'Craft & Altar Care';
  }
}
