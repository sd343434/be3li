import {
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { User } from '@prisma/client';
import type { Response } from 'express';
import { randomUUID } from 'node:crypto';
import type { UploadRef } from '@be3li/shared';
import { CurrentUser } from '../auth/decorators';
import { ApiError } from '../common/api-error';
import { PrismaService } from '../prisma/prisma.service';
import { STORAGE_PROVIDER, type StorageProvider } from '../storage/storage.provider';
import { EXTENSIONS, sniffMime, UPLOAD_MAX_BYTES } from './sniff';

/** Private verification documents: only the owner and admins can read them back. */
@Controller('uploads')
export class UploadsController {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  @Post()
  // One byte over the limit is let through so the handler can answer with a clear error.
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: UPLOAD_MAX_BYTES + 1, files: 1 } }))
  async upload(@CurrentUser() user: User, @UploadedFile() file?: Express.Multer.File): Promise<UploadRef> {
    if (!file?.buffer?.length) throw new ApiError(400, 'upload_invalid', 'No file received');
    if (file.size > UPLOAD_MAX_BYTES) throw new ApiError(413, 'upload_too_large', 'File is too large');

    const mimeType = sniffMime(file.buffer);
    if (!mimeType) throw new ApiError(400, 'upload_invalid', 'Only JPEG, PNG, WebP or PDF files are accepted');

    const id = randomUUID();
    const storageKey = `documents/${user.id}/${id}.${EXTENSIONS[mimeType]}`;
    await this.storage.put(storageKey, file.buffer);
    const row = await this.prisma.upload.create({
      data: { id, ownerId: user.id, purpose: 'seller_document', storageKey, mimeType, sizeBytes: file.size },
    });
    return { id: row.id, mimeType: row.mimeType, sizeBytes: row.sizeBytes };
  }

  @Get(':id')
  async download(
    @CurrentUser() user: User,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Res() res: Response,
  ) {
    const row = await this.prisma.upload.findUnique({ where: { id } });
    // Someone else's document looks exactly like a missing one.
    if (!row || (row.ownerId !== user.id && user.role !== 'admin')) {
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
}
