import { Prisma, PrismaClient } from '@prisma/client';
import { SEED_CATEGORIES } from './categories.seed';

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
    console.log('Settings:', Object.keys(DEFAULT_SETTINGS).join(', '));

    // Categories are created once; later edits from the admin panel are never overwritten.
    let created = 0;
    for (const [index, cat] of SEED_CATEGORIES.entries()) {
      const before = await prisma.category.findUnique({ where: { slug: cat.slug } });
      const parent =
        before ??
        (await prisma.category.create({
          data: {
            slug: cat.slug,
            nameAr: cat.nameAr,
            nameEn: cat.nameEn,
            icon: cat.icon,
            isRealEstate: cat.isRealEstate ?? false,
            attributesSchema: (cat.attributes ?? []) as unknown as Prisma.InputJsonValue,
            sortOrder: (index + 1) * 10,
          },
        }));
      if (!before) created++;
      for (const [childIndex, [slug, nameAr, nameEn]] of (cat.children ?? []).entries()) {
        if (await prisma.category.findUnique({ where: { slug } })) continue;
        await prisma.category.create({
          data: {
            parentId: parent.id,
            slug,
            nameAr,
            nameEn,
            icon: cat.icon,
            isRealEstate: parent.isRealEstate,
            sortOrder: (childIndex + 1) * 10,
          },
        });
        created++;
      }
    }
    console.log(`Categories: ${created} created, ${await prisma.category.count()} total`);
  } finally {
    await prisma.$disconnect();
  }
}

void main();
