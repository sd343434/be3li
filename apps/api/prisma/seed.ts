import { PrismaClient } from '@prisma/client';

/** Default platform settings. Safe to run again: existing values are kept. */
const DEFAULT_SETTINGS: Record<string, number | string> = {
  deposit_percent: 10,
};

async function main() {
  const prisma = new PrismaClient();
  try {
    for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
      await prisma.setting.upsert({ where: { key }, create: { key, value }, update: {} });
    }
    console.log('Seeded settings:', Object.keys(DEFAULT_SETTINGS).join(', '));
  } finally {
    await prisma.$disconnect();
  }
}

void main();
