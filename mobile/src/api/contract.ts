import type {
  CollectorPrice, CollectorProfile, CreateCollectorInput, CreateOfferInput, CreateRequestInput, DealActionBody, DealDetail,
  DealListItem, DealStatus, FeedItem, FilePurpose, Material, Me, Message, MyOffer, OfferView, PickupRequest, ReferencePrice,
  Role, VerificationDoc, DisputeReason,
} from './types';

/**
 * Ilova faqat shu interfeys orqali ishlaydi. Ikki amalga oshirish:
 *  - HttpApi — haqiqiy NestJS backend (/v1)
 *  - DemoApi — telefon ichida, serversiz; qarama-qarshi tomonni simulyatsiya qiladi
 */
export interface Api {
  readonly mode: 'demo' | 'server';

  requestOtp(phone: string): Promise<{ devCode?: string }>;
  verifyOtp(phone: string, code: string): Promise<{ me: Me; isNew: boolean }>;
  logout(): Promise<void>;
  me(): Promise<Me>;
  updateName(name: string): Promise<void>;
  setRole(role: Exclude<Role, 'ADMIN'>): Promise<Me>;

  materials(): Promise<Material[]>;
  referencePrices(lat: number, lng: number): Promise<ReferencePrice[]>;
  uploadFile(file: Blob, purpose: FilePurpose): Promise<string>;
  /** Avtorizatsiyali rasm → <img src> uchun URL */
  fileUrl(key: string): Promise<string>;

  createRequest(input: CreateRequestInput): Promise<PickupRequest>;
  myRequests(): Promise<PickupRequest[]>;
  getRequest(id: string): Promise<PickupRequest>;
  cancelRequest(id: string): Promise<void>;
  repostRequest(id: string, windowStart: string, windowEnd: string): Promise<PickupRequest>;
  offersForRequest(requestId: string): Promise<OfferView[]>;
  acceptOffer(offerId: string): Promise<DealDetail>;

  collectorProfile(): Promise<CollectorProfile | null>;
  createCollectorProfile(input: CreateCollectorInput): Promise<CollectorProfile>;
  updateCollectorProfile(input: Partial<CreateCollectorInput> & { isAvailable?: boolean }): Promise<CollectorProfile>;
  setPrices(items: { materialId: string; pricePerKg: number | null }[]): Promise<CollectorPrice[]>;
  submitVerification(documents: VerificationDoc[]): Promise<void>;
  feed(q: { lat?: number; lng?: number }): Promise<FeedItem[]>;
  createOffer(requestId: string, input: CreateOfferInput): Promise<void>;
  myOffers(): Promise<MyOffer[]>;
  withdrawOffer(offerId: string): Promise<void>;

  deals(status?: DealStatus): Promise<DealListItem[]>;
  deal(id: string): Promise<DealDetail>;
  dealAction(id: string, body: DealActionBody): Promise<DealDetail>;
  rate(dealId: string, stars: number, tags: string[], comment?: string): Promise<void>;
  messages(dealId: string): Promise<Message[]>;
  sendMessage(dealId: string, body: string): Promise<Message>;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export type { DisputeReason };
