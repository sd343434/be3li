import { Inject, Injectable } from '@nestjs/common';
import { ENV, type Env } from '../config/env';
import { IntegrationsService } from '../integrations/integrations.service';
import { LocalDiskStorage, S3Storage, type S3Config, type StorageName } from './storage.provider';

/**
 * Decides where files go. New files go to the bucket connected in the panel
 * (or in the server's settings), otherwise to the server's disk. Each file
 * remembers where it was put, so connecting a bucket later does not lose the
 * files already on the disk.
 */
@Injectable()
export class StorageRouter {
  private readonly local: LocalDiskStorage;
  private bucket: { key: string; storage: S3Storage } | null = null;

  constructor(
    private readonly integrations: IntegrationsService,
    @Inject(ENV) private readonly env: Env,
  ) {
    this.local = new LocalDiskStorage(env.uploadDir);
  }

  private async s3(): Promise<S3Storage | null> {
    const panel = await this.integrations.get('storage');
    const config: S3Config | undefined = panel ?? this.env.s3;
    if (!config) return null;
    const key = JSON.stringify([config.endpoint, config.region, config.bucket, config.accessKeyId, config.secretAccessKey]);
    if (this.bucket?.key !== key) this.bucket = { key, storage: new S3Storage(config) };
    return this.bucket.storage;
  }

  private async at(where: string): Promise<LocalDiskStorage | S3Storage> {
    if (where !== 's3') return this.local;
    const bucket = await this.s3();
    if (!bucket) throw new Error('This file is in a bucket that is no longer connected');
    return bucket;
  }

  /** Stores the file and says where, to be saved with its record. */
  async put(key: string, data: Buffer, mimeType: string): Promise<StorageName> {
    const bucket = await this.s3();
    await (bucket ?? this.local).put(key, data, mimeType);
    return bucket ? 's3' : 'local';
  }

  async get(key: string, where: string): Promise<Buffer> {
    return (await this.at(where)).get(key);
  }

  async delete(key: string, where: string): Promise<void> {
    await (await this.at(where)).delete(key);
  }

  /** A short-lived link straight to the bucket, when the file is in one. */
  async directUrl(key: string, where: string): Promise<string | null> {
    return where === 's3' ? ((await this.at(where)) as S3Storage).directUrl(key) : null;
  }
}
