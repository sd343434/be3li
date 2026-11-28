import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { attachAuctionSocket } from './auctions/auction-socket';
import { setupApp } from './app.setup';
import { ENV, type Env } from './config/env';

// Prisma's CLI reads .env on its own; the running server needs it loaded too.
if (existsSync('.env')) process.loadEnvFile('.env');

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const env = app.get<Env>(ENV);
  setupApp(app);
  if (env.trustProxy) app.set('trust proxy', 1);
  app.enableCors({ origin: env.corsOrigins });
  app.enableShutdownHooks();
  attachAuctionSocket(app);
  await app.listen(env.port);
  new Logger('API').log(`be3li API listening on :${env.port}`);
}

void bootstrap();
