import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

/** Qat'iy material katalogi (spetsifikatsiya 2-band). Nav bo'yicha bo'linish MVP'da yo'q. */
const MATERIALS = [
  { id: 'CARDBOARD', nameUz: 'Karton', nameRu: 'Картон', sortOrder: 10 },
  { id: 'PAPER', nameUz: 'Qog\'oz', nameRu: 'Бумага', sortOrder: 20 },
  { id: 'PET', nameUz: 'PET butilka', nameRu: 'ПЭТ бутылка', sortOrder: 30 },
  { id: 'FILM', nameUz: 'Plyonka', nameRu: 'Плёнка', sortOrder: 40 },
  { id: 'HARD_PLASTIC', nameUz: 'Qattiq plastik', nameRu: 'Твёрдый пластик', sortOrder: 50 },
  { id: 'FERROUS', nameUz: 'Qora metall', nameRu: 'Чёрный металл', sortOrder: 60 },
  { id: 'ALUMINUM', nameUz: 'Alyuminiy', nameRu: 'Алюминий', sortOrder: 70 },
  { id: 'COPPER', nameUz: 'Mis', nameRu: 'Медь', sortOrder: 80 },
  { id: 'GLASS', nameUz: 'Shisha', nameRu: 'Стекло', sortOrder: 90, typicallyFree: true },
];

/**
 * FAQAT DEV/DEMO uchun shartli raqamlar — bozor narxi EMAS.
 * Production'da seed narxlar admin panelidan (PUT /v1/admin/seed-prices/:id) haqiqiy so'rovnoma asosida kiritiladi.
 */
const DEMO_SEED_PRICES: Record<string, [number, number, number]> = {
  CARDBOARD: [800, 1000, 1300],
  PAPER: [600, 800, 1000],
  PET: [1500, 2000, 2500],
  FILM: [1000, 1300, 1600],
  HARD_PLASTIC: [1200, 1500, 2000],
  FERROUS: [2000, 2500, 3000],
  ALUMINUM: [10000, 12000, 15000],
  COPPER: [60000, 70000, 80000],
  GLASS: [0, 0, 100],
};

async function main() {
  for (const m of MATERIALS) {
    await prisma.material.upsert({ where: { id: m.id }, create: m, update: { nameUz: m.nameUz, nameRu: m.nameRu, sortOrder: m.sortOrder } });
  }
  if (process.env.NODE_ENV !== 'production') {
    for (const [materialId, [minPerKg, medianPerKg, maxPerKg]] of Object.entries(DEMO_SEED_PRICES)) {
      await prisma.seedPrice.upsert({
        where: { materialId },
        create: { materialId, minPerKg, medianPerKg, maxPerKg, source: 'DEMO — haqiqiy bozor narxi emas' },
        update: {},
      });
    }
  }
  console.log(`Seeded ${MATERIALS.length} materials`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
