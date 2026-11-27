import {
  Controller,
  Get,
  Inject,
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
import { STORAGE_PROVIDER, type StorageProvider } from '../storage/storage.provider';
import { EXTENSIONS, sniffMime, UPLOAD_MAX_BYTES } from './sniff';

/**
 * Two kinds of upload:
 * - `seller_document` (default): private, only the owner and admins read it back.
 * - `listing_image`: a listing photo, images only, served publicly at /media/:id.
 * - `delivery_proof`: the courier's photo at the door, images only, private like documents.
 */
@Controller()
export class UploadsController {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  @Post('uploads')
  // One byte over the limit is let through so the handler can answer with a clear error.
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: UPLOAD_MAX_BYTES + 1, files: 1 } }))
  async upload(
    @CurrentUser() user: User,
    @UploadedFile() file?: Express.Multer.File,
    @Query('purpose') purposeParam?: string,
  ): Promise<UploadRef> {
    const purpose = purposeParam === 'listing_image' || purposeParam === 'delivery_proof' ? purposeParam : 'seller_document';
    if (!file?.buffer?.length) throw new ApiError(400, 'upload_invalid', 'No file received');
    if (file.size > UPLOAD_MAX_BYTES) throw new ApiError(413, 'upload_too_large', 'File is too large');

    const mimeType = sniffMime(file.buffer);
    if (!mimeType) throw new ApiError(400, 'upload_invalid', 'Only JPEG, PNG, WebP or PDF files are accepted');
    if (purpose !== 'seller_document' && mimeType === 'application/pdf') {
      throw new ApiError(400, 'upload_invalid', 'Photos must be images');
    }

    const id = randomUUID();
    const folder = purpose === 'listing_image' ? 'listings' : purpose === 'delivery_proof' ? 'proofs' : 'documents';
    const storageKey = `${folder}/${user.id}/${id}.${EXTENSIONS[mimeType]}`;
    await this.storage.put(storageKey, file.buffer);
    const row = await this.prisma.upload.create({
      data: { id, ownerId: user.id, purpose, storageKey, mimeType, sizeBytes: file.size },
    });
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
    // Documents and delivery proofs are private; listing photos have their own public route.
    if (!row || row.purpose === 'listing_image' || (row.ownerId !== user.id && user.role !== 'admin')) {
      throw new ApiError(404, 'not_found', 'File not found');
    }
    const data = await this.storage.get(row.storageKey);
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

  /** Listing photos are public and never change, so they cache for a long time. */
  @Public()
  @Get('media/:id')
  async media(@Param('id', new ParseUUIDPipe()) id: string, @Res() res: Response) {
    const row = await this.prisma.upload.findUnique({ where: { id } });
    if (!row || row.purpose !== 'listing_image') throw new ApiError(404, 'not_found', 'File not found');
    const data = await this.storage.get(row.storageKey);
    res
      .set({
        'Content-Type': row.mimeType,
        'Content-Length': String(data.length),
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
        'Cross-Origin-Resource-Policy': 'cross-origin',
      })
      .send(data);
  }
}
