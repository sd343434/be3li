import {
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { User } from '@prisma/client';
import type { Response } from 'express';
import { randomUUID } from 'node:crypto';
import type { UploadRef } from '@be3li/shared';
import { CurrentUser, Public } from '../auth/decorators';
import { ApiError } from '../common/api-error';
import { PrismaService } from '../prisma/prisma.service';
import { StorageRouter } from '../storage/storage.router';
import { assertAllowed } from '../auth/auth.guard';
import { EXTENSIONS, sniffMime, UPLOAD_MAX_BYTES, VIDEO_MAX_BYTES, VIDEO_MAX_SECONDS } from './sniff';
import { isMp4, mp4DurationSeconds } from './video';

const PURPOSES = ['seller_document', 'listing_image', 'listing_video', 'delivery_proof', 'chat_image', 'banner_image', 'transfer_receipt'];
const PUBLIC_PURPOSES = ['listing_image', 'listing_video', 'banner_image'];

/**
 * Two kinds of upload:
 * - `seller_document` (default): private, only the owner and admins read it back.
 * - `listing_image`: a listing photo, images only, served publicly at /media/:id.
 * - `listing_video`: a reel, MP4 / MOV up to two minutes, served publicly at /media/:id.
 * - `delivery_proof`: the courier's photo at the door, images only, private like documents.
 */
@Controller()
export class UploadsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageRouter,
  ) {}

  @Post('uploads')
  // One byte over the largest limit is let through so the handler can answer with a clear error.
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: VIDEO_MAX_BYTES + 1, files: 1 } }))
  async upload(
    @CurrentUser() user: User,
    @UploadedFile() file?: Express.Multer.File,
    @Query('purpose') purposeParam?: string,
  ): Promise<UploadRef> {
    const purpose = PURPOSES.includes(purposeParam ?? '') ? purposeParam! : 'seller_document';
    if (!file?.buffer?.length) throw new ApiError(400, 'upload_invalid', 'No file received');

    // Banners are the admin team's alone.
    if (purpose === 'banner_image' && user.role !== 'admin') throw new ApiError(403, 'forbidden', 'Only admins upload banners');
    if (purpose === 'listing_video') return this.storeVideo(user, file);

    if (file.size > UPLOAD_MAX_BYTES) throw new ApiError(413, 'upload_too_large', 'File is too large');
    const mimeType = sniffMime(file.buffer);
    if (!mimeType) throw new ApiError(400, 'upload_invalid', 'Only JPEG, PNG, WebP or PDF files are accepted');
    if (purpose !== 'seller_document' && mimeType === 'application/pdf') {
      throw new ApiError(400, 'upload_invalid', 'Photos must be images');
    }
    const folder = purpose === 'listing_image' ? 'listings' : purpose === 'delivery_proof' ? 'proofs' : purpose === 'chat_image' ? 'chats' : purpose === 'banner_image' ? 'banners' : purpose === 'transfer_receipt' ? 'receipts' : 'documents';
    return this.store(user, file, purpose, mimeType, `${folder}/${user.id}`, EXTENSIONS[mimeType]);
  }

  /** A reel: an MP4 / MOV of at most two minutes. Only approved sellers publish, so only they upload. */
  private async storeVideo(user: User, file: Express.Multer.File): Promise<UploadRef> {
    assertAllowed(user, { approvedSeller: true });
    if (file.size > VIDEO_MAX_BYTES) throw new ApiError(413, 'upload_too_large', 'Video is too large');
    if (!isMp4(file.buffer)) throw new ApiError(400, 'upload_invalid', 'Only MP4 or MOV videos are accepted');
    const seconds = mp4DurationSeconds(file.buffer);
    if (seconds === null || seconds <= 0) throw new ApiError(400, 'upload_invalid', 'This video cannot be read');
    if (seconds > VIDEO_MAX_SECONDS + 0.5) throw new ApiError(400, 'video_too_long', `Videos can run up to ${VIDEO_MAX_SECONDS} seconds`);
    return this.store(user, file, 'listing_video', 'video/mp4', `reels/${user.id}`, 'mp4', seconds);
  }

  private async store(user: User, file: Express.Multer.File, purpose: string, mimeType: string, folder: string, extension: string, durationSeconds?: number): Promise<UploadRef> {
    const id = randomUUID();
    const storageKey = `${folder}/${id}.${extension}`;
    const storage = await this.storage.put(storageKey, file.buffer, mimeType);
    const row = await this.prisma.upload.create({ data: { id, ownerId: user.id, purpose, storageKey, storage, mimeType, sizeBytes: file.size, durationSeconds } });
    return { id: row.id, mimeType: row.mimeType, sizeBytes: row.sizeBytes };
  }

  @Get('uploads/:id')
  async download(
    @CurrentUser() user: User,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Res() res: Response,
  ) {
    const row = await this.prisma.upload.findUnique({ where: { id } });
    // Someone else's document looks exactly like a missing one.
    // Documents and delivery proofs are private; listing media has its own public route.
    if (!row || PUBLIC_PURPOSES.includes(row.purpose)) throw new ApiError(404, 'not_found', 'File not found');
    if (row.ownerId !== user.id && user.role !== 'admin') {
      // A chat photo is also for the other person in that chat — and nobody else.
      const shared = row.purpose === 'chat_image' && (await this.prisma.message.count({ where: { imageId: id, conversation: { OR: [{ buyerId: user.id }, { sellerId: user.id }] } } })) > 0;
      if (!shared) throw new ApiError(404, 'not_found', 'File not found');
    }
    const data = await this.storage.get(row.storageKey, row.storage);
    res
      .set({
        'Content-Type': row.mimeType,
        'Content-Length': String(data.length),
        'Content-Disposition': 'inline',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      })
      .send(data);
  }

  /**
   * Listing photos and reels are public and never change, so they cache for a
   * long time. Videos answer byte ranges, which players need to seek and which
   * iOS requires before it will play at all.
   */
  @Public()
  @Get('media/:id')
  async media(@Param('id', new ParseUUIDPipe()) id: string, @Headers('range') range: string | undefined, @Res() res: Response) {
    const row = await this.prisma.upload.findUnique({ where: { id } });
    if (!row || !PUBLIC_PURPOSES.includes(row.purpose)) throw new ApiError(404, 'not_found', 'File not found');

    // A bucket can serve the file itself: send the client there instead of relaying megabytes.
    const direct = await this.storage.directUrl(row.storageKey, row.storage);
    if (direct) return res.redirect(302, direct);

    const data = await this.storage.get(row.storageKey, row.storage);
    res.set({
      'Content-Type': row.mimeType,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'cross-origin',
    });

    const match = /^bytes=(\d*)-(\d*)$/.exec(range ?? '');
    if (match && (match[1] || match[2])) {
      const total = data.length;
      // "bytes=500-" from 500 to the end; "bytes=-500" the last 500.
      const start = match[1] ? Number(match[1]) : Math.max(0, total - Number(match[2]));
      const end = match[1] && match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
      if (start > end || start >= total) return res.status(416).set('Content-Range', `bytes */${total}`).end();
      return res.status(206).set({ 'Content-Range': `bytes ${start}-${end}/${total}`, 'Content-Length': String(end - start + 1) }).send(data.subarray(start, end + 1));
    }
    return res.set('Content-Length', String(data.length)).send(data);
  }
}
