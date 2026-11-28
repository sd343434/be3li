import { Global, Module } from '@nestjs/common';
import { StorageRouter } from './storage.router';

@Global()
@Module({
  providers: [StorageRouter],
  exports: [StorageRouter],
})
export class StorageModule {}
