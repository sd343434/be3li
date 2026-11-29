#!/usr/bin/env node
/**
 * The demo's housekeeping. Started with the demo stack, it fills an empty
 * database, and then every night (03:00, container time zone) wipes
 * everything visitors did — database rows and uploaded files — and seeds it
 * afresh.  `node reset.mjs now` does one reset immediately and exits.
 */
import { PrismaClient } from '@prisma/client';
import { spawnSync } from 'node:child_process';
import { readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const API_DIR = process.env.API_DIR ?? '/app/apps/api';
const API = process.env.API_URL ?? 'http://api:4000';
const UPLOADS = process.env.UPLOAD_DIR;
const RESET_HOUR = Number(process.env.DEMO_RESET_HOUR ?? 3);
const prisma = new PrismaClient();
const log = (text) => console.log(`[demo] ${new Date().toISOString()} ${text}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, stdio: 'inherit', env: process.env });
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} failed`);
}

async function waitForApi() {
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(`${API}/health`)).ok) return;
    } catch {
      // not up yet
    }
    await sleep(2000);
  }
  throw new Error('The API did not come up');
}

async function reset() {
  log('reset: wiping');
  const tables = await prisma.$queryRaw`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`);
  if (UPLOADS) for (const entry of readdirSync(UPLOADS)) rmSync(join(UPLOADS, entry), { recursive: true, force: true });
  log('reset: seeding');
  run('npx', ['ts-node', 'prisma/seed.ts'], API_DIR); // categories and base settings
  run('node', [join(HERE, 'seed-demo.mjs')], HERE);
  // Marks a complete seeding: a half-done one is redone when the job next starts.
  await prisma.setting.upsert({ where: { key: 'demo_seeded_at' }, create: { key: 'demo_seeded_at', value: new Date().toISOString() }, update: { value: new Date().toISOString() } });
  log('reset: done');
}

async function main() {
  await waitForApi();
  if (process.argv[2] === 'now') return reset();
  if (!(await prisma.setting.findUnique({ where: { key: 'demo_seeded_at' } }))) await reset();
  let lastDay = new Date().toDateString();
  log(`watching: next reset at ${String(RESET_HOUR).padStart(2, '0')}:00`);
  for (;;) {
    await sleep(60_000);
    const now = new Date();
    if (now.getHours() === RESET_HOUR && now.toDateString() !== lastDay) {
      lastDay = now.toDateString();
      // A failed night must not end the job: tomorrow tries again.
      await reset().catch((e) => log(`reset FAILED: ${e.message}`));
    }
  }
}

main()
  .catch((e) => {
    log(`FAILED: ${e.message}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
