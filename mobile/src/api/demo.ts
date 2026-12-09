import { Api, ApiError } from './contract';
import type {
  CollectorCard, CollectorPrice, CollectorProfile, CreateCollectorInput, CreateOfferInput, CreateRequestInput, DealAction,
  DealActionBody, DealActor, DealDetail, DealItemView, DealListItem, DealStatus, DisputeReason, Estimate, FeedItem, FilePurpose,
  Material, Me, Message, MyOffer, OfferStatus, OfferView, PickupRequest, QuantityUnit, ReferencePrice, RequestKind,
  RequestStatus, Role, VerificationDoc,
} from './types';
import { ACTIVE_STATUSES, allowedActions, nextStatus } from '../lib/dealMachine';
import { haversine, TASHKENT_DEFAULT } from '../lib/geo';
import { blobToDataUrl, compressImage } from '../lib/image';

/**
 * DEMO REJIM — serversiz, telefon ichida.
 * Backend qoidalari (holat mashinasi, narx qulfi, tasdiq) shu yerda takrorlangan, qarama-qarshi tomon esa
 * "rejalashtirilgan hodisalar" orqali simulyatsiya qilinadi: har API chaqiruvida vaqti kelganlari bajariladi.
 * Shu tufayli bitta odam ikkala oqimni ham telefonda boshidan oxirigacha sinay oladi.
 */

const STORE_KEY = 'qaytar.demo.v1';
const ME = 'me';

const MATERIALS: Material[] = [
  ['CARDBOARD', 'Karton', 'Картон'],
  ['PAPER', 'Qog\'oz', 'Бумага'],
  ['PET', 'PET butilka', 'ПЭТ бутылка'],
  ['FILM', 'Plyonka', 'Плёнка'],
  ['HARD_PLASTIC', 'Qattiq plastik', 'Твёрдый пластик'],
  ['FERROUS', 'Qora metall', 'Чёрный металл'],
  ['ALUMINUM', 'Alyuminiy', 'Алюминий'],
  ['COPPER', 'Mis', 'Медь'],
  ['GLASS', 'Shisha', 'Стекло'],
].map(([id, nameUz, nameRu], i) => ({ id, nameUz, nameRu, sortOrder: (i + 1) * 10, typicallyFree: id === 'GLASS', active: true }));

const MAT_NAME = Object.fromEntries(MATERIALS.map((m) => [m.id, m.nameUz]));

/** Demo tayanch narxlar — haqiqiy bozor narxi EMAS */
const REF: Record<string, [number, number, number]> = {
  CARDBOARD: [800, 1000, 1300], PAPER: [600, 800, 1000], PET: [1500, 2000, 2500], FILM: [1000, 1300, 1600],
  HARD_PLASTIC: [1200, 1500, 2000], FERROUS: [2000, 2500, 3000], ALUMINUM: [10000, 12000, 15000],
  COPPER: [60000, 70000, 80000], GLASS: [0, 0, 100],
};

const UNIT_KG: Record<QuantityUnit, number> = { KG: 1, BAG: 5, BOX: 0.5, PIECE: 0.03 };

interface DemoCollector extends CollectorCard {
  phone: string;
  priceFactor: number; // medianaga nisbatan
  cutsPrice: boolean; // tortishda narxni tushiradi (narx qulfi oqimini ko'rsatish uchun)
}

const COLLECTORS: DemoCollector[] = [
  { id: 'c1', displayName: 'Akmal aka', kind: 'INDIVIDUAL', companyName: null, vehicle: 'VAN', verified: true, rating: { avg: 4.8, count: 37 }, completedDeals: 41, noShowCount: 0, priceCutCount: 0, weightFlag: false, phone: '+998901112233', priceFactor: 1.1, cutsPrice: false },
  { id: 'c2', displayName: 'EkoRecycle', kind: 'COMPANY', companyName: 'EkoRecycle MChJ', vehicle: 'TRUCK', verified: true, rating: { avg: 4.6, count: 112 }, completedDeals: 130, noShowCount: 1, priceCutCount: 0, weightFlag: false, phone: '+998712004050', priceFactor: 0.95, cutsPrice: false },
  { id: 'c3', displayName: 'Sardor', kind: 'INDIVIDUAL', companyName: null, vehicle: 'CART', verified: true, rating: { avg: 4.1, count: 9 }, completedDeals: 9, noShowCount: 1, priceCutCount: 2, weightFlag: true, phone: '+998935556677', priceFactor: 0.5, cutsPrice: true },
];

const SUPPLIERS: Record<string, { name: string; phone: string; rating: { avg: number; count: number } }> = {
  s1: { name: 'Baraka do\'koni', phone: '+998901234500', rating: { avg: 4.9, count: 21 } },
  s2: { name: 'Rayhon kafesi', phone: '+998977778899', rating: { avg: 4.7, count: 8 } },
  s3: { name: 'Mega ombor', phone: '+998712345678', rating: { avg: 4.5, count: 54 } },
};

const SEED_REQUESTS: { supplierId: string; dLat: number; dLng: number; address: string; items: [string, number, QuantityUnit][]; note?: string; kind?: RequestKind }[] = [
  { supplierId: 's1', dLat: 0.004, dLng: 0.006, address: 'Yunusobod 4-kvartal, 12-uy', items: [['CARDBOARD', 12, 'BAG'], ['PET', 6, 'KG']], note: 'Orqa eshikdan kiring, 2-qavat' },
  { supplierId: 's2', dLat: -0.008, dLng: 0.002, address: 'Amir Temur ko\'chasi 107', items: [['PET', 25, 'KG'], ['ALUMINUM', 3, 'KG']] },
  { supplierId: 's3', dLat: 0.012, dLng: -0.01, address: 'Bodomzor yo\'li, 3-ombor', items: [['CARDBOARD', 180, 'KG'], ['FILM', 40, 'KG'], ['FERROUS', 60, 'KG']], note: 'Yuk mashinasi kirishi mumkin' },
  { supplierId: 's2', dLat: 0.002, dLng: -0.004, address: 'Minor metro yonida', items: [['GLASS', 30, 'KG']], kind: 'FREE', note: 'Shisha bepul, olib keting' },
];

interface DRequest {
  id: string;
  supplierId: string;
  kind: RequestKind;
  status: RequestStatus;
  lat: number;
  lng: number;
  addressText: string;
  note: string | null;
  windowStart: string;
  windowEnd: string;
  expiresAt: string;
  createdAt: string;
  items: { materialId: string; estQuantity: number; estUnit: QuantityUnit; estKg: number }[];
  photoKeys: string[];
}

interface DOffer {
  id: string;
  requestId: string;
  collectorId: string;
  status: OfferStatus;
  etaAt: string;
  message: string | null;
  createdAt: string;
  items: CollectorPrice[];
}

interface DDeal {
  id: string;
  requestId: string;
  offerId: string;
  supplierId: string;
  collectorId: string;
  kind: RequestKind;
  status: DealStatus;
  version: number;
  items: DealItemView[];
  totalAmount: number | null;
  scalePhotoKey: string | null;
  priceChangePending: boolean;
  supplierConfirmDue: string | null;
  timeline: DealDetail['timeline'];
  cancelReason: string | null;
  ratedBy: string[];
  dispute: DealDetail['dispute'];
  updatedAt: string;
  /** Topshiruvchi narx tushirishni bir marta rad etgan — demo yig'uvchi endi kelishilgan narxda tortadi */
  cutRejected: boolean;
}

type Job =
  | { type: 'OFFER'; requestId: string; collectorId: string }
  | { type: 'COLLECTOR_STEP'; dealId: string; action: 'START_ROUTE' | 'ARRIVE' | 'WEIGH' }
  | { type: 'SUPPLIER_ACCEPT'; offerId: string }
  | { type: 'SUPPLIER_REVIEW'; dealId: string }
  | { type: 'RATE_ME'; dealId: string }
  | { type: 'REPLY'; dealId: string }
  | { type: 'VERIFY' }
  | { type: 'RESOLVE_DISPUTE'; dealId: string };

interface State {
  phone: string | null;
  name: string | null;
  role: 'SUPPLIER' | 'COLLECTOR';
  loggedIn: boolean;
  ratingSum: number;
  ratingCount: number;
  profile: CollectorProfile | null;
  myPrices: Record<string, number>;
  requests: DRequest[];
  offers: DOffer[];
  deals: DDeal[];
  messages: Message[];
  files: Record<string, string>;
  jobs: (Job & { at: number })[];
  seq: number;
}

const now = () => new Date().toISOString();
const inMin = (m: number) => new Date(Date.now() + m * 60_000).toISOString();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const round2 = (n: number) => Math.round(n * 100) / 100;
const lineAmount = (w: number, p: number) => Math.round((Math.round(w * 100) * p) / 100);

/** Material nomi yozilgan rangli SVG — demo so'rov rasmlari va tarozi ko'rsatkichi uchun */
function placeholder(title: string, sub: string, hue: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360"><rect width="100%" height="100%" fill="hsl(${hue},45%,88%)"/><rect x="24" y="24" width="432" height="312" rx="24" fill="hsl(${hue},40%,78%)"/><text x="240" y="170" font-family="sans-serif" font-size="40" font-weight="700" text-anchor="middle" fill="hsl(${hue},50%,25%)">${title}</text><text x="240" y="220" font-family="sans-serif" font-size="24" text-anchor="middle" fill="hsl(${hue},40%,30%)">${sub}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function scaleDisplay(kg: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="300"><rect width="100%" height="100%" fill="#2b2f33"/><rect x="40" y="60" width="400" height="140" rx="12" fill="#0d1a0f"/><text x="240" y="160" font-family="monospace" font-size="84" text-anchor="middle" fill="#7CFF7C">${kg.toFixed(2)}</text><text x="240" y="250" font-family="sans-serif" font-size="26" text-anchor="middle" fill="#ccc">kg · tarozi</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export class DemoApi implements Api {
  readonly mode = 'demo' as const;
  private s: State;

  constructor() {
    const raw = localStorage.getItem(STORE_KEY);
    this.s = raw ? (JSON.parse(raw) as State) : this.fresh();
  }

  static reset() {
    localStorage.removeItem(STORE_KEY);
  }

  get hasSession() {
    return this.s.loggedIn;
  }

  private fresh(): State {
    return {
      phone: null, name: null, role: 'SUPPLIER', loggedIn: false, ratingSum: 0, ratingCount: 0, profile: null, myPrices: {},
      requests: [], offers: [], deals: [], messages: [], files: {}, jobs: [], seq: 1,
    };
  }

  private id(prefix: string) {
    return `${prefix}${this.s.seq++}`;
  }

  private save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(this.s));
    } catch {
      // Xotira to'lsa — eski fayllarni tozalaymiz (demo uchun yetarli)
      const keep = new Set([...this.s.requests.flatMap((r) => r.photoKeys), ...this.s.deals.map((d) => d.scalePhotoKey)]);
      for (const k of Object.keys(this.s.files)) if (!keep.has(k)) delete this.s.files[k];
      localStorage.setItem(STORE_KEY, JSON.stringify(this.s));
    }
  }

  private schedule(job: Job, afterSec: number) {
    this.s.jobs.push({ ...job, at: Date.now() + afterSec * 1000 });
  }

  /** Har chaqiruv: kichik tarmoq kechikishi + vaqti kelgan simulyatsiya hodisalari */
  private async op<T>(fn: () => T): Promise<T> {
    await sleep(220);
    this.tick();
    try {
      return fn();
    } finally {
      this.save();
    }
  }

  private fail(msg: string, status = 400): never {
    throw new ApiError(msg, status);
  }

  // ───────────────────────── simulyatsiya ─────────────────────────

  private tick() {
    const t = Date.now();
    for (const r of this.s.requests) if (r.status === 'OPEN' && new Date(r.expiresAt).getTime() < t) {
      r.status = 'EXPIRED';
      for (const o of this.s.offers) if (o.requestId === r.id && o.status === 'PENDING') o.status = 'EXPIRED';
    }
    const due = this.s.jobs.filter((j) => j.at <= t).sort((a, b) => a.at - b.at);
    this.s.jobs = this.s.jobs.filter((j) => j.at > t);
    for (const j of due) {
      try {
        this.runJob(j);
      } catch {
        /* holat o'zgargan — hodisa bekor */
      }
    }
  }

  private runJob(j: Job) {
    switch (j.type) {
      case 'OFFER': {
        const r = this.s.requests.find((x) => x.id === j.requestId);
        const c = COLLECTORS.find((x) => x.id === j.collectorId)!;
        if (!r || r.status !== 'OPEN') return;
        this.s.offers.push({
          id: this.id('o'), requestId: r.id, collectorId: c.id, status: 'PENDING',
          etaAt: new Date(Math.min(new Date(r.windowEnd).getTime() - 10 * 60_000, new Date(r.windowStart).getTime() + 30 * 60_000)).toISOString(),
          message: c.id === 'c2' ? 'Yuk mashinamiz bor, hammasini bir yo\'la olamiz' : c.id === 'c1' ? 'Tarozim o\'zim bilan, vaqtida boraman' : null,
          createdAt: now(),
          items: r.items.map((i) => ({ materialId: i.materialId, pricePerKg: r.kind === 'FREE' ? 0 : Math.round((REF[i.materialId][1] * c.priceFactor) / 50) * 50 })),
        });
        return;
      }
      case 'COLLECTOR_STEP': {
        const d = this.deal_(j.dealId);
        const c = COLLECTORS.find((x) => x.id === d.collectorId)!;
        if (j.action === 'WEIGH') {
          const items = d.items.map((i) => ({
            materialId: i.materialId,
            weightKg: round2(i.estKg * (0.88 + Math.random() * 0.15)),
            pricePerKg: c.cutsPrice && !d.cutRejected && d.kind === 'SALE' ? Math.round((i.lockedPricePerKg * 0.7) / 50) * 50 : undefined,
          }));
          const key = this.id('f');
          this.s.files[key] = scaleDisplay(items.reduce((s, i) => s + i.weightKg, 0));
          this.applyWeigh(d, { items, scalePhotoKey: key });
          this.transition(d, 'WEIGH', 'COLLECTOR');
        } else {
          this.transition(d, j.action, 'COLLECTOR');
          if (j.action === 'START_ROUTE') d.timeline.enRouteAt = now();
          if (j.action === 'ARRIVE') d.timeline.arrivedAt = now();
        }
        return;
      }
      case 'SUPPLIER_ACCEPT': {
        const o = this.s.offers.find((x) => x.id === j.offerId);
        if (!o || o.status !== 'PENDING') return;
        this.createDeal(o);
        return;
      }
      case 'SUPPLIER_REVIEW': {
        const d = this.deal_(j.dealId);
        if (d.status !== 'WEIGHED') return;
        if (d.priceChangePending) {
          this.transition(d, 'REJECT_WEIGHING', 'SUPPLIER');
          this.clearWeigh(d);
          if (this.s.profile) this.s.profile.priceCutCount++;
          this.pushMsg(d.id, d.supplierId, 'Narxni kelishilgandan pastga tushirdingiz — rozi emasman. Kelishilgan narxda qayta torting, iltimos.');
        } else {
          this.transition(d, 'CONFIRM', 'SUPPLIER');
          d.timeline.completedAt = now();
          if (this.s.profile) this.s.profile.completedDeals++;
          this.schedule({ type: 'RATE_ME', dealId: d.id }, 4);
        }
        return;
      }
      case 'RATE_ME': {
        const d = this.deal_(j.dealId);
        const other = d.supplierId === ME ? d.collectorId : d.supplierId;
        if (d.ratedBy.includes(other)) return;
        d.ratedBy.push(other);
        this.s.ratingSum += 5;
        this.s.ratingCount += 1;
        return;
      }
      case 'REPLY': {
        const d = this.deal_(j.dealId);
        const other = d.supplierId === ME ? d.collectorId : d.supplierId;
        this.pushMsg(d.id, other, d.supplierId === ME ? 'Xo\'p, tushundim 👍' : 'Rahmat, kutib turibman');
        return;
      }
      case 'VERIFY': {
        if (this.s.profile?.verificationStatus === 'PENDING') {
          this.s.profile.verificationStatus = 'VERIFIED';
          this.s.profile.verificationNote = 'Demo: avtomatik tasdiqlandi';
        }
        return;
      }
      case 'RESOLVE_DISPUTE': {
        const d = this.deal_(j.dealId);
        if (d.status !== 'DISPUTED' || !d.dispute) return;
        d.dispute = { ...d.dispute, status: 'RESOLVED', resolution: 'FAVOR_SUPPLIER', resolutionNote: 'Demo: admin tarozi rasmi va chatni ko\'rib chiqdi, kelishilgan narx bo\'yicha yakunlandi' };
        d.status = 'COMPLETED';
        d.version++;
        d.timeline.completedAt = d.timeline.completedAt ?? now();
        d.updatedAt = now();
        return;
      }
    }
  }

  private pushMsg(dealId: string, senderId: string, body: string) {
    this.s.messages.push({ id: this.id('m'), dealId, senderId, body, createdAt: now() });
  }

  private deal_(id: string): DDeal {
    const d = this.s.deals.find((x) => x.id === id);
    if (!d) this.fail('Bitim topilmadi', 404);
    return d;
  }

  private transition(d: DDeal, a: DealAction, actor: DealActor) {
    d.status = nextStatus(d.status, a, actor);
    d.version++;
    d.updatedAt = now();
  }

  private applyWeigh(d: DDeal, input: { items: { materialId: string; weightKg: number; pricePerKg?: number }[]; scalePhotoKey?: string }) {
    let total = 0;
    let cut = false;
    for (const it of d.items) {
      const w = input.items.find((x) => x.materialId === it.materialId)!;
      const price = d.kind === 'FREE' ? 0 : (w.pricePerKg ?? it.lockedPricePerKg);
      if (price < it.lockedPricePerKg) cut = true;
      it.weightKg = w.weightKg;
      it.finalPricePerKg = price;
      it.amount = lineAmount(w.weightKg, price);
      it.priceCut = price < it.lockedPricePerKg;
      total += it.amount;
    }
    d.totalAmount = total;
    d.scalePhotoKey = input.scalePhotoKey ?? null;
    d.priceChangePending = cut;
    d.supplierConfirmDue = inMin(24 * 60);
    d.timeline.weighedAt = now();
  }

  private clearWeigh(d: DDeal) {
    for (const it of d.items) Object.assign(it, { weightKg: null, finalPricePerKg: null, amount: null, priceCut: false });
    Object.assign(d, { totalAmount: null, priceChangePending: false, supplierConfirmDue: null });
    d.timeline.weighedAt = null;
  }

  private createDeal(o: DOffer): DDeal {
    const r = this.s.requests.find((x) => x.id === o.requestId)!;
    r.status = 'MATCHED';
    o.status = 'ACCEPTED';
    for (const x of this.s.offers) if (x.requestId === r.id && x.id !== o.id && x.status === 'PENDING') x.status = 'REJECTED';
    const d: DDeal = {
      id: this.id('d'), requestId: r.id, offerId: o.id, supplierId: r.supplierId, collectorId: o.collectorId, kind: r.kind,
      status: 'ACCEPTED', version: 0,
      items: r.items.map((i) => ({
        materialId: i.materialId, nameUz: MAT_NAME[i.materialId], estKg: i.estKg,
        lockedPricePerKg: o.items.find((p) => p.materialId === i.materialId)?.pricePerKg ?? 0,
        finalPricePerKg: null, weightKg: null, amount: null, priceCut: false,
      })),
      totalAmount: null, scalePhotoKey: null, priceChangePending: false, supplierConfirmDue: null,
      timeline: { createdAt: now(), enRouteAt: null, arrivedAt: null, weighedAt: null, completedAt: null, closedAt: null },
      cancelReason: null, ratedBy: [], dispute: null, updatedAt: now(), cutRejected: false,
    };
    this.s.deals.push(d);
    return d;
  }

  private ensureFeed() {
    const open = this.s.requests.filter((r) => r.supplierId !== ME && r.status === 'OPEN' && !this.s.offers.some((o) => o.requestId === r.id && o.collectorId === ME));
    if (open.length >= 2) return;
    const base = this.s.profile ? { lat: this.s.profile.baseLat, lng: this.s.profile.baseLng } : TASHKENT_DEFAULT;
    for (const seed of SEED_REQUESTS) {
      const start = Date.now() + (30 + Math.random() * 90) * 60_000;
      const photo = this.id('f');
      const first = seed.items[0];
      this.s.files[photo] = placeholder(MAT_NAME[first[0]], `${first[1]} ${first[2] === 'BAG' ? 'qop' : 'kg'}`, (first[0].length * 37) % 360);
      this.s.requests.push({
        id: this.id('r'), supplierId: seed.supplierId, kind: seed.kind ?? 'SALE', status: 'OPEN',
        lat: base.lat + seed.dLat + (Math.random() - 0.5) * 0.002, lng: base.lng + seed.dLng + (Math.random() - 0.5) * 0.002,
        addressText: seed.address, note: seed.note ?? null,
        windowStart: new Date(start).toISOString(), windowEnd: new Date(start + 3 * 3_600_000).toISOString(),
        expiresAt: new Date(start + 3 * 3_600_000).toISOString(), createdAt: inMin(-Math.round(Math.random() * 50)),
        items: seed.items.map(([materialId, q, u]) => ({ materialId, estQuantity: q, estUnit: u, estKg: round2(q * UNIT_KG[u]) })),
        photoKeys: [photo],
      });
    }
  }

  private refPrices(): ReferencePrice[] {
    return MATERIALS.map((m) => {
      const [low, median, high] = REF[m.id];
      return { materialId: m.id, low, median, high, samples: 2, source: 'SEED' as const };
    });
  }

  private estimate(r: DRequest): Estimate {
    const totalKg = round2(r.items.reduce((s, i) => s + i.estKg, 0));
    const refs = this.refPrices();
    return {
      totalKg,
      smallVolumeWarning: totalKg < 10,
      lines: r.items.map((i) => {
        const ref = refs.find((x) => x.materialId === i.materialId) ?? null;
        return {
          materialId: i.materialId, estKg: i.estKg, reference: ref,
          approxLow: r.kind === 'SALE' && ref?.low != null ? Math.round(i.estKg * ref.low) : null,
          approxHigh: r.kind === 'SALE' && ref?.high != null ? Math.round(i.estKg * ref.high) : null,
        };
      }),
    };
  }

  private presentRequest(r: DRequest): PickupRequest {
    const d = [...this.s.deals].reverse().find((x) => x.requestId === r.id);
    return {
      ...r,
      items: r.items.map((i) => ({ ...i })),
      deal: d ? { id: d.id, status: d.status } : null,
      offerCount: this.s.offers.filter((o) => o.requestId === r.id && o.status === 'PENDING').length,
    };
  }

  private myCard(): CollectorCard & { phone: string } {
    const p = this.s.profile!;
    return {
      id: ME, displayName: p.displayName, kind: p.kind, companyName: p.companyName, vehicle: p.vehicle,
      verified: p.verificationStatus === 'VERIFIED', rating: this.myRating(), completedDeals: p.completedDeals,
      noShowCount: p.noShowCount, priceCutCount: p.priceCutCount, weightFlag: false, phone: this.s.phone ?? '',
    };
  }

  private myRating() {
    return { avg: this.s.ratingCount ? Math.round((this.s.ratingSum / this.s.ratingCount) * 10) / 10 : null, count: this.s.ratingCount };
  }

  private detail(d: DDeal): DealDetail {
    const r = this.s.requests.find((x) => x.id === d.requestId)!;
    const role: DealActor = d.supplierId === ME ? 'SUPPLIER' : 'COLLECTOR';
    const sup = d.supplierId === ME ? { name: this.s.name, phone: this.s.phone ?? '', rating: this.myRating() } : SUPPLIERS[d.supplierId];
    const col = d.collectorId === ME ? this.myCard() : (({ priceFactor: _p, cutsPrice: _c, ...card }) => card)(COLLECTORS.find((c) => c.id === d.collectorId)!);
    return {
      id: d.id, status: d.status, kind: d.kind, role, version: d.version,
      allowedActions: allowedActions(d.status, role),
      canRate: d.status === 'COMPLETED' && !d.ratedBy.includes(ME),
      request: { id: r.id, lat: r.lat, lng: r.lng, addressText: r.addressText, note: r.note, windowStart: r.windowStart, windowEnd: r.windowEnd, photoKeys: r.photoKeys },
      supplier: { id: d.supplierId, ...sup },
      collector: col,
      items: d.items.map((i) => ({ ...i })),
      totalAmount: d.totalAmount, scalePhotoKey: d.scalePhotoKey, priceChangePending: d.priceChangePending,
      supplierConfirmDue: d.supplierConfirmDue, dispute: d.dispute, timeline: { ...d.timeline }, cancelReason: d.cancelReason,
    };
  }

  // ───────────────────────── Api ─────────────────────────

  requestOtp(_phone: string) {
    return this.op(() => ({ devCode: '111111' }));
  }

  verifyOtp(phone: string, code: string) {
    return this.op(() => {
      if (code !== '111111') this.fail('Kod noto\'g\'ri. Demo rejimda kod: 111111', 401);
      const isNew = this.s.phone !== phone;
      if (isNew) this.s = { ...this.fresh(), phone };
      this.s.loggedIn = true;
      return { me: this.meSync(), isNew };
    });
  }

  async logout() {
    this.s.loggedIn = false;
    this.save();
  }

  private meSync(): Me {
    return {
      id: ME, phone: this.s.phone ?? '', name: this.s.name, role: this.s.role, status: 'ACTIVE', rating: this.myRating(),
      collector: this.s.profile ? { ...this.s.profile } : null,
    };
  }

  me() {
    return this.op(() => this.meSync());
  }

  updateName(name: string) {
    return this.op(() => {
      this.s.name = name.trim();
    });
  }

  setRole(role: Exclude<Role, 'ADMIN'>) {
    return this.op(() => {
      const active = this.s.deals.some((d) => ACTIVE_STATUSES.includes(d.status));
      if (active) this.fail('Faol bitimlar tugaguncha rolni o\'zgartirib bo\'lmaydi');
      this.s.role = role;
      return this.meSync();
    });
  }

  materials() {
    return this.op(() => MATERIALS);
  }

  referencePrices(_lat: number, _lng: number) {
    return this.op(() => this.refPrices());
  }

  async uploadFile(file: Blob, _purpose: FilePurpose) {
    const small = await compressImage(file, 640, 0.7);
    const url = await blobToDataUrl(small);
    return this.op(() => {
      const key = this.id('f');
      this.s.files[key] = url;
      return key;
    });
  }

  async fileUrl(key: string) {
    const url = this.s.files[key];
    if (!url) throw new ApiError('Rasm topilmadi', 404);
    return url;
  }

  createRequest(input: CreateRequestInput) {
    return this.op(() => {
      if (this.s.role !== 'SUPPLIER') this.fail('Faqat topshiruvchi so\'rov yaratadi', 403);
      if (!input.photoKeys.length) this.fail('Kamida bitta rasm kerak');
      if (new Date(input.windowEnd).getTime() - new Date(input.windowStart).getTime() < 30 * 60_000) this.fail('Vaqt oralig\'i kamida 30 daqiqa');
      if (this.s.requests.filter((r) => r.supplierId === ME && r.status === 'OPEN').length >= 5) this.fail('Bir vaqtda ko\'pi bilan 5 ta ochiq so\'rov');
      const r: DRequest = {
        id: this.id('r'), supplierId: ME, kind: input.kind, status: 'OPEN', lat: input.lat, lng: input.lng,
        addressText: input.addressText.trim(), note: input.note?.trim() || null, windowStart: input.windowStart, windowEnd: input.windowEnd,
        expiresAt: new Date(Math.min(new Date(input.windowEnd).getTime(), Date.now() + 72 * 3_600_000)).toISOString(), createdAt: now(),
        items: input.items.map((i) => ({ ...i, estKg: round2(i.estQuantity * UNIT_KG[i.estUnit]) })),
        photoKeys: input.photoKeys,
      };
      this.s.requests.push(r);
      this.schedule({ type: 'OFFER', requestId: r.id, collectorId: 'c1' }, 4);
      this.schedule({ type: 'OFFER', requestId: r.id, collectorId: 'c2' }, 9);
      if (r.kind === 'SALE') this.schedule({ type: 'OFFER', requestId: r.id, collectorId: 'c3' }, 14);
      return { ...this.presentRequest(r), estimate: this.estimate(r) };
    });
  }

  myRequests() {
    return this.op(() =>
      this.s.requests.filter((r) => r.supplierId === ME).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((r) => this.presentRequest(r)),
    );
  }

  getRequest(id: string) {
    return this.op(() => {
      const r = this.s.requests.find((x) => x.id === id && x.supplierId === ME);
      if (!r) this.fail('So\'rov topilmadi', 404);
      return { ...this.presentRequest(r), estimate: this.estimate(r) };
    });
  }

  cancelRequest(id: string) {
    return this.op(() => {
      const r = this.s.requests.find((x) => x.id === id && x.supplierId === ME);
      if (!r || r.status !== 'OPEN') this.fail('Faqat ochiq so\'rovni bekor qilish mumkin');
      r.status = 'CANCELLED';
      for (const o of this.s.offers) if (o.requestId === id && o.status === 'PENDING') o.status = 'REJECTED';
    });
  }

  async repostRequest(id: string, windowStart: string, windowEnd: string) {
    const old = this.s.requests.find((x) => x.id === id);
    if (!old) throw new ApiError('So\'rov topilmadi', 404);
    return this.createRequest({
      kind: old.kind, lat: old.lat, lng: old.lng, addressText: old.addressText, note: old.note ?? undefined, windowStart, windowEnd,
      items: old.items.map(({ materialId, estQuantity, estUnit }) => ({ materialId, estQuantity, estUnit })), photoKeys: old.photoKeys,
    });
  }

  offersForRequest(requestId: string) {
    return this.op(() => {
      const r = this.s.requests.find((x) => x.id === requestId);
      if (!r) this.fail('So\'rov topilmadi', 404);
      const refs = this.refPrices();
      return this.s.offers
        .filter((o) => o.requestId === requestId && (o.status === 'PENDING' || o.status === 'ACCEPTED'))
        .map((o): OfferView => {
          const c = COLLECTORS.find((x) => x.id === o.collectorId)!;
          const { priceFactor: _p, cutsPrice: _c, phone: _ph, ...card } = c;
          const items = o.items.map((it) => {
            const median = refs.find((x) => x.materialId === it.materialId)?.median ?? null;
            return {
              ...it, median,
              deviationPct: median ? Math.round(((it.pricePerKg - median) / median) * 100) : null,
              belowMedian: median ? it.pricePerKg < median * 0.6 : false,
            };
          });
          return {
            id: o.id, status: o.status, etaAt: o.etaAt, message: o.message, createdAt: o.createdAt, collector: card, items,
            anyBelowMedian: items.some((i) => i.belowMedian),
            estimatedTotal: o.items.reduce((s, it) => s + Math.round((r.items.find((i) => i.materialId === it.materialId)?.estKg ?? 0) * it.pricePerKg), 0),
          };
        })
        .sort((a, b) => b.estimatedTotal - a.estimatedTotal);
    });
  }

  acceptOffer(offerId: string) {
    return this.op(() => {
      const o = this.s.offers.find((x) => x.id === offerId);
      if (!o || o.status !== 'PENDING') this.fail('Taklif endi amalda emas', 409);
      const r = this.s.requests.find((x) => x.id === o.requestId)!;
      if (r.status !== 'OPEN') this.fail('So\'rov endi ochiq emas', 409);
      const d = this.createDeal(o);
      this.schedule({ type: 'COLLECTOR_STEP', dealId: d.id, action: 'START_ROUTE' }, 6);
      this.schedule({ type: 'COLLECTOR_STEP', dealId: d.id, action: 'ARRIVE' }, 14);
      this.schedule({ type: 'COLLECTOR_STEP', dealId: d.id, action: 'WEIGH' }, 22);
      return this.detail(d);
    });
  }

  collectorProfile() {
    return this.op(() =>
      this.s.profile
        ? { ...this.s.profile, prices: Object.entries(this.s.myPrices).map(([materialId, pricePerKg]) => ({ materialId, pricePerKg })) }
        : null,
    );
  }

  createCollectorProfile(input: CreateCollectorInput) {
    return this.op(() => {
      if (this.s.profile) this.fail('Profil allaqachon mavjud', 409);
      if (input.kind === 'COMPANY' && !/^\d{9}$/.test(input.tin ?? '')) this.fail('STIR 9 ta raqamdan iborat');
      this.s.profile = {
        userId: ME, kind: input.kind, displayName: input.displayName.trim(), companyName: input.companyName ?? null, tin: input.tin ?? null,
        vehicle: input.vehicle, serviceRadiusM: input.serviceRadiusM, baseLat: input.baseLat, baseLng: input.baseLng, isAvailable: true,
        verificationStatus: 'NONE', verificationNote: null, completedDeals: 0, noShowCount: 0, priceCutCount: 0,
      };
      return { ...this.s.profile };
    });
  }

  updateCollectorProfile(input: Partial<CreateCollectorInput> & { isAvailable?: boolean }) {
    return this.op(() => {
      if (!this.s.profile) this.fail('Avval profil yarating', 404);
      const clean = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));
      Object.assign(this.s.profile, clean);
      return { ...this.s.profile };
    });
  }

  setPrices(items: { materialId: string; pricePerKg: number | null }[]) {
    return this.op(() => {
      for (const i of items) {
        if (i.pricePerKg === null) delete this.s.myPrices[i.materialId];
        else this.s.myPrices[i.materialId] = i.pricePerKg;
      }
      return Object.entries(this.s.myPrices).map(([materialId, pricePerKg]) => ({ materialId, pricePerKg }));
    });
  }

  submitVerification(documents: VerificationDoc[]) {
    return this.op(() => {
      const p = this.s.profile;
      if (!p) this.fail('Avval profil yarating', 404);
      const need = p.kind === 'INDIVIDUAL' ? ['PASSPORT', 'SELFIE'] : ['TIN_CERTIFICATE', 'PASSPORT'];
      const missing = need.filter((k) => !documents.some((d) => d.kind === k));
      if (missing.length) this.fail(`Yetishmayotgan hujjatlar: ${missing.join(', ')}`);
      p.verificationStatus = 'PENDING';
      p.documents = documents;
      this.schedule({ type: 'VERIFY' }, 5);
    });
  }

  feed(q: { lat?: number; lng?: number }) {
    return this.op((): FeedItem[] => {
      const p = this.s.profile;
      if (!p) this.fail('Avval yig\'uvchi profilini yarating', 404);
      if (p.verificationStatus !== 'VERIFIED') this.fail('Lenta faqat tasdiqlangan yig\'uvchilar uchun', 403);
      this.ensureFeed();
      const origin = q.lat !== undefined && q.lng !== undefined ? { lat: q.lat, lng: q.lng } : { lat: p.baseLat, lng: p.baseLng };
      return this.s.requests
        .filter((r) => r.supplierId !== ME && r.status === 'OPEN')
        .filter((r) => !this.s.offers.some((o) => o.requestId === r.id && o.collectorId === ME))
        .filter((r) => r.kind === 'FREE' || r.items.some((i) => this.s.myPrices[i.materialId] !== undefined))
        .map((r) => ({ r, dist: haversine(origin.lat, origin.lng, r.lat, r.lng) }))
        .filter(({ dist }) => dist <= p.serviceRadiusM)
        .sort((a, b) => a.dist - b.dist)
        .map(({ r, dist }) => ({
          id: r.id, kind: r.kind, approxLat: Math.round(r.lat * 1000) / 1000, approxLng: Math.round(r.lng * 1000) / 1000,
          distanceM: Math.round(dist), windowStart: r.windowStart, windowEnd: r.windowEnd, expiresAt: r.expiresAt, note: r.note,
          offerCount: this.s.offers.filter((o) => o.requestId === r.id && o.status === 'PENDING').length,
          items: r.items.map((i) => ({ ...i })), photoKeys: r.photoKeys,
        }));
    });
  }

  createOffer(requestId: string, input: CreateOfferInput) {
    return this.op(() => {
      const p = this.s.profile;
      if (!p || p.verificationStatus !== 'VERIFIED') this.fail('Faqat tasdiqlangan yig\'uvchilar taklif yuboradi', 403);
      const r = this.s.requests.find((x) => x.id === requestId);
      if (!r || r.status !== 'OPEN') this.fail('So\'rov ochiq emas');
      if (this.s.offers.some((o) => o.requestId === requestId && o.collectorId === ME)) this.fail('Bu so\'rovga allaqachon taklif yuborgansiz', 409);
      if (new Date(input.etaAt) > new Date(r.windowEnd)) this.fail('Kelish vaqti so\'rov oralig\'i ichida bo\'lishi kerak');
      const override = new Map((input.prices ?? []).map((x) => [x.materialId, x.pricePerKg]));
      const items = r.items.map((i) => {
        if (r.kind === 'FREE') return { materialId: i.materialId, pricePerKg: 0 };
        const price = override.get(i.materialId) ?? this.s.myPrices[i.materialId];
        if (price === undefined) this.fail(`${MAT_NAME[i.materialId]} uchun narx kerak`);
        return { materialId: i.materialId, pricePerKg: price };
      });
      const o: DOffer = { id: this.id('o'), requestId, collectorId: ME, status: 'PENDING', etaAt: input.etaAt, message: input.message ?? null, createdAt: now(), items };
      this.s.offers.push(o);
      this.schedule({ type: 'SUPPLIER_ACCEPT', offerId: o.id }, 5);
    });
  }

  myOffers() {
    return this.op((): MyOffer[] =>
      this.s.offers
        .filter((o) => o.collectorId === ME)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((o) => {
          const d = this.s.deals.find((x) => x.offerId === o.id);
          return { id: o.id, requestId: o.requestId, status: o.status, etaAt: o.etaAt, createdAt: o.createdAt, items: o.items, deal: d ? { id: d.id, status: d.status } : null };
        }),
    );
  }

  withdrawOffer(offerId: string) {
    return this.op(() => {
      const o = this.s.offers.find((x) => x.id === offerId && x.collectorId === ME);
      if (!o || o.status !== 'PENDING') this.fail('Faqat kutilayotgan taklifni qaytarib olish mumkin');
      o.status = 'WITHDRAWN';
    });
  }

  deals(status?: DealStatus) {
    return this.op((): DealListItem[] =>
      this.s.deals
        .filter((d) => (d.supplierId === ME || d.collectorId === ME) && (!status || d.status === status))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .map((d) => {
          const r = this.s.requests.find((x) => x.id === d.requestId)!;
          return {
            id: d.id, status: d.status, kind: d.kind, role: d.supplierId === ME ? 'SUPPLIER' : 'COLLECTOR', totalAmount: d.totalAmount,
            window: { start: r.windowStart, end: r.windowEnd }, addressText: r.addressText, updatedAt: d.updatedAt, materials: d.items.map((i) => i.materialId),
          };
        }),
    );
  }

  deal(id: string) {
    return this.op(() => this.detail(this.deal_(id)));
  }

  dealAction(id: string, b: DealActionBody) {
    return this.op(() => {
      const d = this.deal_(id);
      const actor: DealActor = d.supplierId === ME ? 'SUPPLIER' : d.collectorId === ME ? 'COLLECTOR' : this.fail('Siz bu bitim ishtirokchisi emassiz', 403);
      const r = this.s.requests.find((x) => x.id === d.requestId)!;

      switch (b.action) {
        case 'START_ROUTE':
          this.transition(d, 'START_ROUTE', actor);
          d.timeline.enRouteAt = now();
          break;
        case 'ARRIVE':
          this.transition(d, 'ARRIVE', actor);
          d.timeline.arrivedAt = now();
          break;
        case 'WEIGH': {
          if (d.kind === 'SALE' && !b.input.scalePhotoKey) this.fail('Tarozi ko\'rsatkichi rasmi majburiy');
          if (b.input.items.length !== d.items.length) this.fail('Har bir material uchun vazn kiriting (olinmagani uchun 0)');
          if (b.input.items.every((i) => i.weightKg === 0)) this.fail('Hech narsa olinmagan bo\'lsa, bitimni bekor qiling');
          nextStatus(d.status, 'WEIGH', actor);
          this.applyWeigh(d, b.input);
          this.transition(d, 'WEIGH', actor);
          this.schedule({ type: 'SUPPLIER_REVIEW', dealId: d.id }, 6);
          break;
        }
        case 'REJECT_WEIGHING':
          this.transition(d, 'REJECT_WEIGHING', actor);
          this.clearWeigh(d);
          d.cutRejected = true;
          this.schedule({ type: 'COLLECTOR_STEP', dealId: d.id, action: 'WEIGH' }, 8);
          break;
        case 'CONFIRM':
          this.transition(d, 'CONFIRM', actor);
          d.timeline.completedAt = now();
          d.priceChangePending = false;
          this.schedule({ type: 'RATE_ME', dealId: d.id }, 4);
          break;
        case 'CANCEL':
          this.transition(d, 'CANCEL', actor);
          d.cancelReason = b.reason;
          d.timeline.closedAt = now();
          r.status = actor === 'SUPPLIER' ? 'CANCELLED' : 'OPEN';
          break;
        case 'MARK_NO_SHOW':
          this.transition(d, 'MARK_NO_SHOW', actor);
          d.timeline.closedAt = now();
          r.status = new Date(r.windowEnd) > new Date() ? 'OPEN' : 'EXPIRED';
          for (const o of this.s.offers) if (o.requestId === r.id && o.status === 'REJECTED') o.status = 'PENDING';
          break;
        case 'OPEN_DISPUTE':
          this.transition(d, 'OPEN_DISPUTE', actor);
          d.dispute = { id: this.id('x'), reason: b.reason as DisputeReason, status: 'OPEN', description: b.description, resolution: null, resolutionNote: null };
          this.schedule({ type: 'RESOLVE_DISPUTE', dealId: d.id }, 20);
          break;
      }
      return this.detail(d);
    });
  }

  rate(dealId: string, _stars: number, _tags: string[]) {
    return this.op(() => {
      const d = this.deal_(dealId);
      if (d.status !== 'COMPLETED') this.fail('Faqat yakunlangan bitim baholanadi');
      if (d.ratedBy.includes(ME)) this.fail('Siz bu bitimni allaqachon baholagansiz', 409);
      d.ratedBy.push(ME);
    });
  }

  messages(dealId: string) {
    return this.op(() => this.s.messages.filter((m) => m.dealId === dealId));
  }

  sendMessage(dealId: string, body: string) {
    return this.op(() => {
      const d = this.deal_(dealId);
      const m: Message = { id: this.id('m'), dealId, senderId: ME, body: body.trim(), createdAt: now() };
      this.s.messages.push(m);
      if (!this.s.jobs.some((j) => j.type === 'REPLY' && j.dealId === d.id)) this.schedule({ type: 'REPLY', dealId: d.id }, 3);
      return m;
    });
  }
}
