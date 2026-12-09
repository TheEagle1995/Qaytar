/**
 * To'liq oqim e2e — haqiqiy PostgreSQL+PostGIS va Redis bilan (mock yo'q).
 * Talab: qaytar_test bazasi migratsiya qilingan, Redis 1-baza bo'sh bo'lishi mumkin.
 */
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/qaytar_test';
process.env.REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://localhost:6379/1';
process.env.OTP_DEV_ECHO = 'true';
process.env.ADMIN_PHONES = '+998900000001';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-test-access-secret-xx';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-test-refresh-secret-x';
process.env.UPLOAD_DIR = '/tmp/qaytar-test-uploads';

import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import Redis from 'ioredis';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { DealsService } from '../src/deals/deals.service';
import { JobsService } from '../src/jobs/jobs.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { RecurringService } from '../src/recurring/recurring.service';
import { REDIS } from '../src/redis/redis.module';

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 1)]);
const SHOP = { lat: 41.365, lng: 69.285 }; // Yunusobod
const BASE = { lat: 41.36, lng: 69.28 }; // ~700 m

let app: INestApplication;
let prisma: PrismaService;
let http: ReturnType<typeof request>;
let phoneSeq = 100;

const hours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();

async function login(phone = `+998901${String(phoneSeq++).padStart(6, '0')}`) {
  const r1 = await http.post('/v1/auth/otp/request').send({ phone }).expect(200);
  const r2 = await http.post('/v1/auth/otp/verify').send({ phone, code: r1.body.devCode }).expect(200);
  return { token: r2.body.accessToken as string, refresh: r2.body.refreshToken as string, id: r2.body.user.id as string, phone };
}

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

async function upload(token: string, purpose: string): Promise<string> {
  const r = await http.post(`/v1/files?purpose=${purpose}`).set(auth(token)).attach('file', JPEG, 'a.jpg').expect(201);
  return r.body.key;
}

/** Tasdiqlangan yig'uvchi: rol → profil → narxlar → hujjatlar → admin tasdig'i */
async function verifiedCollector(admin: string, prices: Record<string, number> = { CARDBOARD: 1100, PET: 2000 }) {
  const u = await login();
  const role = await http.post('/v1/me/role').set(auth(u.token)).send({ role: 'COLLECTOR' }).expect(201);
  const token = role.body.accessToken as string;
  await http
    .post('/v1/collector/profile')
    .set(auth(token))
    .send({ kind: 'INDIVIDUAL', displayName: `Yig'uvchi ${u.phone.slice(-3)}`, vehicle: 'VAN', serviceRadiusM: 5000, baseLat: BASE.lat, baseLng: BASE.lng })
    .expect(201);
  await http
    .put('/v1/collector/prices')
    .set(auth(token))
    .send({ items: Object.entries(prices).map(([materialId, pricePerKg]) => ({ materialId, pricePerKg })) })
    .expect(200);
  const passport = await upload(token, 'VERIFICATION');
  const selfie = await upload(token, 'VERIFICATION');
  await http
    .post('/v1/collector/verification')
    .set(auth(token))
    .send({ documents: [{ kind: 'PASSPORT', fileKey: passport }, { kind: 'SELFIE', fileKey: selfie }] })
    .expect(201);
  await http.post(`/v1/admin/verifications/${u.id}`).set(auth(admin)).send({ decision: 'APPROVE' }).expect(200);
  return { ...u, token };
}

async function createRequest(token: string, overrides: Record<string, unknown> = {}) {
  const photo = await upload(token, 'REQUEST_PHOTO');
  const r = await http
    .post('/v1/requests')
    .set(auth(token))
    .send({
      kind: 'SALE',
      ...SHOP,
      addressText: 'Yunusobod 4-kvartal, 12-uy, "Baraka" do\'koni',
      windowStart: hours(1),
      windowEnd: hours(4),
      items: [
        { materialId: 'CARDBOARD', estQuantity: 10, estUnit: 'BAG' },
        { materialId: 'PET', estQuantity: 8, estUnit: 'KG' },
      ],
      photoKeys: [photo],
      ...overrides,
    })
    .expect(201);
  return r.body;
}

beforeAll(async () => {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = mod.createNestApplication();
  configureApp(app);
  await app.init();
  prisma = app.get(PrismaService);
  await app.get<Redis>(REDIS).flushdb();
  await prisma.$executeRawUnsafe(`
    TRUNCATE messages, disputes, ratings, deal_events, deal_items, deals, offer_items, offers,
      request_photos, pickup_request_items, pickup_requests, recurring_pickups, collector_price_history,
      collector_prices, verification_documents, collector_profiles, files, refresh_tokens, users, seed_prices CASCADE`);
  const materials = await prisma.material.count();
  if (!materials) throw new Error('Run seed first: npm run seed (against test DB)');
  http = request(app.getHttpServer());
});

afterAll(async () => {
  await app?.close();
});

describe('Qaytar e2e', () => {
  let admin: Awaited<ReturnType<typeof login>>;
  let supplier: Awaited<ReturnType<typeof login>>;
  let c1: Awaited<ReturnType<typeof verifiedCollector>>;
  let c2: Awaited<ReturnType<typeof verifiedCollector>>;

  beforeAll(async () => {
    admin = await login('+998900000001');
    supplier = await login();
    c1 = await verifiedCollector(admin.token, { CARDBOARD: 1100, PET: 2000 });
    c2 = await verifiedCollector(admin.token, { CARDBOARD: 900, PET: 2200 });
    for (const [id, v] of Object.entries({ CARDBOARD: [800, 1000, 1300], PET: [1500, 2000, 2500] }))
      await http.put(`/v1/admin/seed-prices/${id}`).set(auth(admin.token)).send({ minPerKg: v[0], medianPerKg: v[1], maxPerKg: v[2], source: 'test' }).expect(200);
  });

  describe('auth', () => {
    it('admin phone gets ADMIN role; refresh rotation detects reuse', async () => {
      const me = await http.get('/v1/me').set(auth(admin.token)).expect(200);
      expect(me.body.role).toBe('ADMIN');

      const r1 = await http.post('/v1/auth/refresh').send({ refreshToken: supplier.refresh }).expect(200);
      await http.post('/v1/auth/refresh').send({ refreshToken: supplier.refresh }).expect(401); // qayta ishlatish
      await http.post('/v1/auth/refresh').send({ refreshToken: r1.body.refreshToken }).expect(401); // barcha sessiyalar yopildi
    });

    it('wrong OTP rejected, resend throttled', async () => {
      const phone = '+998909999999';
      await http.post('/v1/auth/otp/request').send({ phone }).expect(200);
      await http.post('/v1/auth/otp/verify').send({ phone, code: '000000' }).expect(401);
      await http.post('/v1/auth/otp/request').send({ phone }).expect(429);
    });

    it('rejects unauthenticated and wrong-role access', async () => {
      await http.get('/v1/me').expect(401);
      await http.get('/v1/requests/feed').set(auth(supplier.token)).expect(403);
    });
  });

  describe('pricing & collector rules', () => {
    it('reference price falls back to SEED until 5 computed samples', async () => {
      const r = await http.get(`/v1/prices/reference?lat=${SHOP.lat}&lng=${SHOP.lng}`).set(auth(supplier.token)).expect(200);
      const cardboard = r.body.find((x: { materialId: string }) => x.materialId === 'CARDBOARD');
      expect(cardboard).toMatchObject({ source: 'SEED', median: 1000, samples: 2 });
    });

    it('price list changes are rate-limited after the first-hour grace', async () => {
      await prisma.collectorPriceHistory.updateMany({ where: { collectorId: c2.id }, data: { createdAt: new Date(Date.now() - 2 * 3_600_000) } });
      await http.put('/v1/collector/prices').set(auth(c2.token)).send({ items: [{ materialId: 'CARDBOARD', pricePerKg: 950 }] }).expect(429);
    });

    it('unverified collector cannot see feed', async () => {
      const u = await login();
      const t = (await http.post('/v1/me/role').set(auth(u.token)).send({ role: 'COLLECTOR' })).body.accessToken;
      await http.post('/v1/collector/profile').set(auth(t)).send({ kind: 'INDIVIDUAL', displayName: 'Yangi', vehicle: 'CART', serviceRadiusM: 2000, baseLat: BASE.lat, baseLng: BASE.lng }).expect(201);
      await http.get('/v1/requests/feed').set(auth(t)).expect(403);
    });

    it('company collector must provide TIN', async () => {
      const u = await login();
      const t = (await http.post('/v1/me/role').set(auth(u.token)).send({ role: 'COLLECTOR' })).body.accessToken;
      await http.post('/v1/collector/profile').set(auth(t)).send({ kind: 'COMPANY', displayName: 'EcoRecycle', companyName: 'EcoRecycle MChJ', vehicle: 'TRUCK', serviceRadiusM: 20000, baseLat: BASE.lat, baseLng: BASE.lng }).expect(400);
    });
  });

  describe('happy path: request → offers → accept → weigh → confirm → rate', () => {
    let requestId: string;
    let dealId: string;

    it('supplier creates request with estimate', async () => {
      const r = await createRequest(supplier.token);
      requestId = r.id;
      expect(r.estimate.totalKg).toBe(58); // 10 qop × 5 + 8 kg
      expect(r.estimate.smallVolumeWarning).toBe(false);
    });

    it('feed hides exact address and shows rounded location + distance', async () => {
      const r = await http.get('/v1/requests/feed').set(auth(c1.token)).expect(200);
      const item = r.body.find((x: { id: string }) => x.id === requestId);
      expect(item).toBeDefined();
      expect(item.addressText).toBeUndefined();
      expect(item.approxLat).toBe(41.365);
      expect(item.distanceM).toBeGreaterThan(500);
      expect(item.distanceM).toBeLessThan(900);
    });

    it('collectors send offers; supplier sees comparison sorted by total', async () => {
      await http.post(`/v1/requests/${requestId}/offers`).set(auth(c1.token)).send({ etaAt: hours(2) }).expect(201);
      await http
        .post(`/v1/requests/${requestId}/offers`)
        .set(auth(c2.token))
        .send({ etaAt: hours(1.5), prices: [{ materialId: 'CARDBOARD', pricePerKg: 500 }] })
        .expect(201);
      await http.post(`/v1/requests/${requestId}/offers`).set(auth(c1.token)).send({ etaAt: hours(2) }).expect(409);

      const r = await http.get(`/v1/requests/${requestId}/offers`).set(auth(supplier.token)).expect(200);
      expect(r.body).toHaveLength(2);
      expect(r.body[0].collector.id).toBe(c1.id); // 50×1100 + 8×2000 = 71 000 > 50×500 + 8×2200
      expect(r.body[0].estimatedTotal).toBe(71000);
      expect(r.body[1].anyBelowMedian).toBe(true); // 500 < 1000×0.6
      expect(r.body[0].collector.verified).toBe(true);
    });

    it('concurrent accept of two offers yields exactly one deal', async () => {
      const offers = (await http.get(`/v1/requests/${requestId}/offers`).set(auth(supplier.token))).body;
      const results = await Promise.all(
        offers.map((o: { id: string }) => http.post(`/v1/offers/${o.id}/accept`).set(auth(supplier.token))),
      );
      const ok = results.filter((r) => r.status === 200);
      expect(ok).toHaveLength(1);
      expect(results.filter((r) => r.status === 409)).toHaveLength(1);
      dealId = ok[0].body.id;
      // Natija qaysi taklif g'olib bo'lishidan qat'i nazar oqim c1 bilan davom etishi uchun: g'olibni aniqlaymiz
      const deal = await prisma.deal.findUniqueOrThrow({ where: { id: dealId } });
      if (deal.collectorId !== c1.id) {
        // c2 yutgan bo'lsa — rollarni almashtiramiz (test deterministik bo'lishi uchun)
        [c1, c2] = [c2, c1];
      }
      expect(ok[0].body.request.addressText).toContain('Baraka'); // bitimdan keyin manzil ochiladi
      expect(ok[0].body.collector.phone).toBe(c1.phone);
    });

    it('arrive is GPS-gated', async () => {
      await http.post(`/v1/deals/${dealId}/en-route`).set(auth(c1.token)).expect(200);
      await http.post(`/v1/deals/${dealId}/arrive`).set(auth(c1.token)).send(BASE).expect(400); // 700 m
      await http.post(`/v1/deals/${dealId}/arrive`).set(auth(c1.token)).send({ lat: 41.3651, lng: 69.2851 }).expect(200);
    });

    it('supplier cannot weigh; scale photo required; all materials required', async () => {
      await http.post(`/v1/deals/${dealId}/weigh`).set(auth(supplier.token)).send({ items: [{ materialId: 'PET', weightKg: 1 }] }).expect(403);
      await http
        .post(`/v1/deals/${dealId}/weigh`)
        .set(auth(c1.token))
        .send({ items: [{ materialId: 'CARDBOARD', weightKg: 40 }, { materialId: 'PET', weightKg: 7 }] })
        .expect(400);
      const photo = await upload(c1.token, 'SCALE_PHOTO');
      await http
        .post(`/v1/deals/${dealId}/weigh`)
        .set(auth(c1.token))
        .send({ items: [{ materialId: 'CARDBOARD', weightKg: 40 }], scalePhotoKey: photo })
        .expect(400);
    });

    it('price cut requires supplier approval; rejection is recorded against collector', async () => {
      const photo = await upload(c1.token, 'SCALE_PHOTO');
      const locked = (await http.get(`/v1/deals/${dealId}`).set(auth(c1.token))).body.items.find((i: { materialId: string }) => i.materialId === 'CARDBOARD').lockedPricePerKg;
      const w = await http
        .post(`/v1/deals/${dealId}/weigh`)
        .set(auth(c1.token))
        .send({ items: [{ materialId: 'CARDBOARD', weightKg: 40.5, pricePerKg: locked - 300 }, { materialId: 'PET', weightKg: 7.25 }], scalePhotoKey: photo })
        .expect(200);
      expect(w.body.priceChangePending).toBe(true);

      await http.post(`/v1/deals/${dealId}/reject-weighing`).set(auth(supplier.token)).send({ reason: 'Narx kelishilgandan past' }).expect(200);
      const p = await prisma.collectorProfile.findUniqueOrThrow({ where: { userId: c1.id } });
      expect(p.priceCutCount).toBe(1);
    });

    it('re-weigh at locked price, supplier confirms cash, totals are exact', async () => {
      const photo = await upload(c1.token, 'SCALE_PHOTO');
      const w = await http
        .post(`/v1/deals/${dealId}/weigh`)
        .set(auth(c1.token))
        .send({ items: [{ materialId: 'CARDBOARD', weightKg: 40.5 }, { materialId: 'PET', weightKg: 7.25 }], scalePhotoKey: photo })
        .expect(200);
      const d = w.body;
      const expected = d.items.reduce((s: number, i: { weightKg: number; lockedPricePerKg: number }) => s + Math.round(i.weightKg * i.lockedPricePerKg), 0);
      expect(d.totalAmount).toBe(expected);
      expect(d.allowedActions).toEqual(['OPEN_DISPUTE']); // yig'uvchi faqat kutadi yoki nizo ochadi

      await http.post(`/v1/deals/${dealId}/confirm`).set(auth(c1.token)).expect(403);
      const c = await http.post(`/v1/deals/${dealId}/confirm`).set(auth(supplier.token)).expect(200);
      expect(c.body.status).toBe('COMPLETED');
      expect(c.body.canRate).toBe(true);

      const p = await prisma.collectorProfile.findUniqueOrThrow({ where: { userId: c1.id } });
      expect(p.completedDeals).toBe(1);
      expect(p.weightRatioCount).toBe(1);
    });

    it('both sides rate once, tags validated per side', async () => {
      await http.post(`/v1/deals/${dealId}/rating`).set(auth(supplier.token)).send({ stars: 5, tags: ['READY_ON_TIME'] }).expect(400);
      await http.post(`/v1/deals/${dealId}/rating`).set(auth(supplier.token)).send({ stars: 5, tags: ['ON_TIME', 'FAIR_WEIGHT'] }).expect(201);
      await http.post(`/v1/deals/${dealId}/rating`).set(auth(supplier.token)).send({ stars: 4 }).expect(409);
      await http.post(`/v1/deals/${dealId}/rating`).set(auth(c1.token)).send({ stars: 4, tags: ['ACCURATE_DESCRIPTION'] }).expect(201);
      const pub = await http.get(`/v1/collectors/${c1.id}`).set(auth(supplier.token)).expect(200);
      expect(pub.body.rating).toEqual({ avg: 5, count: 1 });
      expect(pub.body.priceCutCount).toBe(1);
    });

    it('event log is complete and ordered', async () => {
      const e = await http.get(`/v1/deals/${dealId}/events`).set(auth(supplier.token)).expect(200);
      expect(e.body.map((x: { type: string }) => x.type)).toEqual([
        'OFFER_ACCEPTED', 'START_ROUTE', 'ARRIVE', 'WEIGH', 'REJECT_WEIGHING', 'WEIGH', 'CONFIRM',
      ]);
    });

    it('outsiders cannot read the deal; admin can', async () => {
      await http.get(`/v1/deals/${dealId}`).set(auth(c2.token)).expect(403);
      await http.get(`/v1/deals/${dealId}`).set(auth(admin.token)).expect(200);
    });

    it('chat works on completed deal within dispute window', async () => {
      await http.post(`/v1/deals/${dealId}/messages`).set(auth(c1.token)).send({ body: 'Rahmat, keyingi hafta ham kelaman' }).expect(201);
      const m = await http.get(`/v1/deals/${dealId}/messages`).set(auth(supplier.token)).expect(200);
      expect(m.body).toHaveLength(1);
    });
  });

  describe('no-show: grace period, counter, request reopened with other offers restored', () => {
    it('flow', async () => {
      const req = await createRequest(supplier.token);
      const o1 = (await http.post(`/v1/requests/${req.id}/offers`).set(auth(c1.token)).send({ etaAt: hours(2) }).expect(201)).body;
      await http.post(`/v1/requests/${req.id}/offers`).set(auth(c2.token)).send({ etaAt: hours(2) }).expect(201);
      const deal = (await http.post(`/v1/offers/${o1.id}/accept`).set(auth(supplier.token)).expect(200)).body;

      await http.post(`/v1/deals/${deal.id}/no-show`).set(auth(supplier.token)).expect(400); // hali erta

      // Vaqt oralig'ini kelajakda qoldirib, "kelmadi"ni majburlash uchun windowEnd'ni 31 daqiqa orqaga suramiz,
      // keyin qayta ochilish tekshiruvi uchun windowEnd'ni yana kelajakka qaytaramiz.
      await prisma.pickupRequest.update({ where: { id: req.id }, data: { windowStart: new Date(Date.now() - 3 * 3_600_000), windowEnd: new Date(Date.now() - 31 * 60_000) } });
      await http.post(`/v1/deals/${deal.id}/no-show`).set(auth(supplier.token)).expect(200);

      const p = await prisma.collectorProfile.findUniqueOrThrow({ where: { userId: c1.id } });
      expect(p.noShowCount).toBe(1);
      const r = await prisma.pickupRequest.findUniqueOrThrow({ where: { id: req.id } });
      expect(r.status).toBe('EXPIRED'); // oraliq o'tgan — qayta joylash kerak

      const reposted = await http.post(`/v1/requests/${req.id}/repost`).set(auth(supplier.token)).send({ windowStart: hours(1), windowEnd: hours(3) }).expect(201);
      expect(reposted.body.items).toHaveLength(2);
      expect(reposted.body.photoKeys).toHaveLength(1);
    });

    it('collector cancel reopens request and restores competing offers', async () => {
      const req = await createRequest(supplier.token);
      const o1 = (await http.post(`/v1/requests/${req.id}/offers`).set(auth(c1.token)).send({ etaAt: hours(2) })).body;
      const o2 = (await http.post(`/v1/requests/${req.id}/offers`).set(auth(c2.token)).send({ etaAt: hours(2) })).body;
      const deal = (await http.post(`/v1/offers/${o1.id}/accept`).set(auth(supplier.token)).expect(200)).body;
      await http.post(`/v1/deals/${deal.id}/cancel`).set(auth(c1.token)).send({ reason: 'Mashina buzildi' }).expect(200);

      expect((await prisma.pickupRequest.findUniqueOrThrow({ where: { id: req.id } })).status).toBe('OPEN');
      expect((await prisma.offer.findUniqueOrThrow({ where: { id: o2.id } })).status).toBe('PENDING');
      // ikkinchi bitim xuddi shu so'rovda yaratila oladi (partial unique index)
      const deal2 = (await http.post(`/v1/offers/${o2.id}/accept`).set(auth(supplier.token)).expect(200)).body;
      expect(deal2.collector.id).toBe(c2.id);
      await http.post(`/v1/deals/${deal2.id}/cancel`).set(auth(supplier.token)).send({ reason: 'Rejalar o\'zgardi' }).expect(200);
      expect((await prisma.pickupRequest.findUniqueOrThrow({ where: { id: req.id } })).status).toBe('CANCELLED');
    });
  });

  describe('system jobs', () => {
    async function weighedDeal(priceCut: boolean) {
      const req = await createRequest(supplier.token, { items: [{ materialId: 'CARDBOARD', estQuantity: 30, estUnit: 'KG' }] });
      const o = (await http.post(`/v1/requests/${req.id}/offers`).set(auth(c2.token)).send({ etaAt: hours(2) }).expect(201)).body;
      const deal = (await http.post(`/v1/offers/${o.id}/accept`).set(auth(supplier.token)).expect(200)).body;
      await http.post(`/v1/deals/${deal.id}/arrive`).set(auth(c2.token)).send(SHOP).expect(200);
      const photo = await upload(c2.token, 'SCALE_PHOTO');
      await http
        .post(`/v1/deals/${deal.id}/weigh`)
        .set(auth(c2.token))
        .send({ items: [{ materialId: 'CARDBOARD', weightKg: 28, ...(priceCut && { pricePerKg: 100 }) }], scalePhotoKey: photo })
        .expect(200);
      await prisma.deal.update({ where: { id: deal.id }, data: { supplierConfirmDue: new Date(Date.now() - 1000) } });
      return deal.id as string;
    }

    it('auto-confirms silent supplier; auto-disputes silent price cut', async () => {
      const okId = await weighedDeal(false);
      const cutId = await weighedDeal(true);
      const res = await app.get(DealsService).processConfirmDeadlines();
      expect(res).toEqual({ confirmed: 1, disputed: 1 });
      expect((await prisma.deal.findUniqueOrThrow({ where: { id: okId } })).status).toBe('COMPLETED');
      const cut = await prisma.deal.findUniqueOrThrow({ where: { id: cutId }, include: { dispute: true } });
      expect(cut.status).toBe('DISPUTED');
      expect(cut.dispute?.reason).toBe('PRICE_CHANGED');
    });

    it('admin resolves dispute in supplier favour; counters updated', async () => {
      const d = await prisma.dispute.findFirstOrThrow({ where: { status: 'OPEN' } });
      await http.post(`/v1/admin/disputes/${d.id}/resolve`).set(auth(supplier.token)).send({ resolution: 'FAVOR_SUPPLIER', outcome: 'CANCELLED', note: 'x' }).expect(403);
      await http
        .post(`/v1/admin/disputes/${d.id}/resolve`)
        .set(auth(admin.token))
        .send({ resolution: 'FAVOR_SUPPLIER', outcome: 'CANCELLED', note: 'Tarozi rasmi va chat ko\'rib chiqildi' })
        .expect(200);
      await http.post(`/v1/admin/disputes/${d.id}/resolve`).set(auth(admin.token)).send({ resolution: 'DISMISSED', outcome: 'COMPLETED', note: 'again' }).expect(409);
      const p = await prisma.collectorProfile.findUniqueOrThrow({ where: { userId: c2.id } });
      expect(p.disputesLost).toBe(1);
    });

    it('expires stale open requests and their pending offers', async () => {
      const req = await createRequest(supplier.token);
      await http.post(`/v1/requests/${req.id}/offers`).set(auth(c1.token)).send({ etaAt: hours(2) }).expect(201);
      await prisma.pickupRequest.update({ where: { id: req.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
      expect(await app.get(JobsService).expireRequests()).toBeGreaterThanOrEqual(1);
      expect((await prisma.offer.findFirstOrThrow({ where: { requestId: req.id } })).status).toBe('EXPIRED');
    });

    it('recurring pickup requires history and generates idempotently', async () => {
      // supplier ↔ c1 o'rtasida yakunlangan bitim bor (happy path)
      const tomorrowWeekday = ((new Date(Date.now() + 5 * 3_600_000 + 86_400_000).getUTCDay() + 6) % 7) + 1;
      const body = {
        collectorId: c1.id, weekday: tomorrowWeekday, windowStartMin: 600, windowEndMin: 720, ...SHOP,
        addressText: 'Baraka do\'koni', items: [{ materialId: 'CARDBOARD', estQuantity: 20, estUnit: 'BAG' }],
      };
      const stranger = await verifiedCollector(admin.token);
      await http.post('/v1/recurring').set(auth(supplier.token)).send({ ...body, collectorId: stranger.id }).expect(400);
      await http.post('/v1/recurring').set(auth(supplier.token)).send(body).expect(201);

      const svc = app.get(RecurringService);
      expect(await svc.generateForTomorrow()).toBe(1);
      expect(await svc.generateForTomorrow()).toBe(0);
      const deals = await http.get('/v1/deals?status=ACCEPTED').set(auth(c1.token)).expect(200);
      expect(deals.body.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('auto-suspension after repeated no-shows', () => {
    it('3rd no-show suspends collector and blocks new offers', async () => {
      await prisma.collectorProfile.update({ where: { userId: c1.id }, data: { noShowCount: 2 } });
      const req = await createRequest(supplier.token);
      const o = (await http.post(`/v1/requests/${req.id}/offers`).set(auth(c1.token)).send({ etaAt: hours(2) }).expect(201)).body;
      const deal = (await http.post(`/v1/offers/${o.id}/accept`).set(auth(supplier.token)).expect(200)).body;
      await prisma.pickupRequest.update({ where: { id: req.id }, data: { windowStart: new Date(Date.now() - 3 * 3_600_000), windowEnd: new Date(Date.now() - 31 * 60_000) } });
      await http.post(`/v1/deals/${deal.id}/no-show`).set(auth(supplier.token)).expect(200);

      expect((await prisma.user.findUniqueOrThrow({ where: { id: c1.id } })).status).toBe('SUSPENDED');
      const req2 = await createRequest(supplier.token);
      await http.post(`/v1/requests/${req2.id}/offers`).set(auth(c1.token)).send({ etaAt: hours(2) }).expect(403);
      await http.post('/v1/auth/refresh').send({ refreshToken: c1.refresh }).expect(401);
    });
  });

  describe('admin stats', () => {
    it('reports GMV of completed deals', async () => {
      const s = await http.get('/v1/admin/stats').set(auth(admin.token)).expect(200);
      expect(s.body.completed.count).toBeGreaterThanOrEqual(2);
      expect(s.body.completed.gmv).toBeGreaterThan(0);
      expect(s.body.byMaterial.length).toBeGreaterThan(0);
    });
  });
});
