// Backend javob shakllari (api/src/** bilan mos). Sanalar JSON'da ISO satr.

export type Role = 'SUPPLIER' | 'COLLECTOR' | 'ADMIN';
export type RequestKind = 'SALE' | 'FREE';
export type RequestStatus = 'OPEN' | 'MATCHED' | 'EXPIRED' | 'CANCELLED';
export type QuantityUnit = 'KG' | 'BAG' | 'BOX' | 'PIECE';
export type CollectorKind = 'INDIVIDUAL' | 'COMPANY';
export type VehicleType = 'CART' | 'CAR' | 'VAN' | 'TRUCK';
export type VerificationStatus = 'NONE' | 'PENDING' | 'VERIFIED' | 'REJECTED';
export type FilePurpose = 'REQUEST_PHOTO' | 'SCALE_PHOTO' | 'VERIFICATION';
export type OfferStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'WITHDRAWN' | 'EXPIRED';
export type DealStatus = 'ACCEPTED' | 'EN_ROUTE' | 'ARRIVED' | 'WEIGHED' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW' | 'DISPUTED';
export type DisputeReason = 'WEIGHT_MISMATCH' | 'PRICE_CHANGED' | 'NOT_PAID' | 'NO_SHOW' | 'BEHAVIOR' | 'OTHER';
export type DealAction =
  | 'START_ROUTE' | 'ARRIVE' | 'WEIGH' | 'REJECT_WEIGHING' | 'CONFIRM' | 'AUTO_CONFIRM'
  | 'CANCEL' | 'MARK_NO_SHOW' | 'OPEN_DISPUTE' | 'RESOLVE_COMPLETE' | 'RESOLVE_CANCEL';
export type DealActor = 'SUPPLIER' | 'COLLECTOR' | 'SYSTEM' | 'ADMIN';

export interface Material {
  id: string;
  nameUz: string;
  nameRu: string;
  sortOrder: number;
  typicallyFree: boolean;
  active: boolean;
}

export interface RatingSummary {
  avg: number | null;
  count: number;
}

export interface CollectorPrice {
  materialId: string;
  pricePerKg: number;
}

export interface VerificationDoc {
  kind: 'PASSPORT' | 'SELFIE' | 'TIN_CERTIFICATE' | 'LICENSE';
  fileKey: string;
}

export interface CollectorProfile {
  userId: string;
  kind: CollectorKind;
  displayName: string;
  companyName: string | null;
  tin: string | null;
  vehicle: VehicleType;
  serviceRadiusM: number;
  baseLat: number;
  baseLng: number;
  isAvailable: boolean;
  verificationStatus: VerificationStatus;
  verificationNote: string | null;
  completedDeals: number;
  noShowCount: number;
  priceCutCount: number;
  prices?: CollectorPrice[];
  documents?: VerificationDoc[];
}

export interface Me {
  id: string;
  phone: string;
  name: string | null;
  role: Role;
  status: 'ACTIVE' | 'SUSPENDED';
  rating: RatingSummary;
  collector: CollectorProfile | null;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export interface ReferencePrice {
  materialId: string;
  median: number | null;
  low: number | null;
  high: number | null;
  samples: number;
  source: 'COMPUTED' | 'SEED' | 'NONE';
}

export interface RequestItem {
  materialId: string;
  estQuantity: number;
  estUnit: QuantityUnit;
  estKg: number;
}

export interface Estimate {
  totalKg: number;
  smallVolumeWarning: boolean;
  lines: { materialId: string; estKg: number; reference: ReferencePrice | null; approxLow: number | null; approxHigh: number | null }[];
}

export interface PickupRequest {
  id: string;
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
  items: RequestItem[];
  photoKeys: string[];
  deal?: { id: string; status: DealStatus } | null;
  offerCount?: number;
  estimate?: Estimate;
}

export interface CreateRequestInput {
  kind: RequestKind;
  lat: number;
  lng: number;
  addressText: string;
  note?: string;
  windowStart: string;
  windowEnd: string;
  items: { materialId: string; estQuantity: number; estUnit: QuantityUnit }[];
  photoKeys: string[];
}

export interface CollectorCard {
  id: string;
  displayName: string;
  kind: CollectorKind;
  companyName: string | null;
  vehicle: VehicleType;
  verified: boolean;
  rating: RatingSummary;
  completedDeals: number;
  noShowCount: number;
  priceCutCount: number;
  weightFlag: boolean;
}

export interface OfferView {
  id: string;
  status: OfferStatus;
  etaAt: string;
  message: string | null;
  createdAt: string;
  collector: CollectorCard;
  items: { materialId: string; pricePerKg: number; median: number | null; deviationPct: number | null; belowMedian: boolean }[];
  anyBelowMedian: boolean;
  estimatedTotal: number;
}

export interface FeedItem {
  id: string;
  kind: RequestKind;
  approxLat: number;
  approxLng: number;
  distanceM: number;
  windowStart: string;
  windowEnd: string;
  expiresAt: string;
  note: string | null;
  offerCount: number;
  items: RequestItem[];
  photoKeys: string[];
}

export interface MyOffer {
  id: string;
  requestId: string;
  status: OfferStatus;
  etaAt: string;
  createdAt: string;
  items: CollectorPrice[];
  deal: { id: string; status: DealStatus } | null;
}

export interface CreateOfferInput {
  etaAt: string;
  message?: string;
  prices?: CollectorPrice[];
}

export interface DealListItem {
  id: string;
  status: DealStatus;
  kind: RequestKind;
  role: 'SUPPLIER' | 'COLLECTOR';
  totalAmount: number | null;
  window: { start: string; end: string };
  addressText: string;
  updatedAt: string;
  materials: string[];
}

export interface DealItemView {
  materialId: string;
  nameUz: string;
  estKg: number;
  lockedPricePerKg: number;
  finalPricePerKg: number | null;
  weightKg: number | null;
  amount: number | null;
  priceCut: boolean;
}

export interface DealDetail {
  id: string;
  status: DealStatus;
  kind: RequestKind;
  role: DealActor;
  version: number;
  allowedActions: DealAction[];
  canRate: boolean;
  request: {
    id: string;
    lat: number;
    lng: number;
    addressText: string;
    note: string | null;
    windowStart: string;
    windowEnd: string;
    photoKeys: string[];
  };
  supplier: { id: string; name: string | null; phone: string; rating: RatingSummary };
  collector: (CollectorCard & { phone: string }) | null;
  items: DealItemView[];
  totalAmount: number | null;
  scalePhotoKey: string | null;
  priceChangePending: boolean;
  supplierConfirmDue: string | null;
  dispute: { id: string; reason: DisputeReason; status: 'OPEN' | 'RESOLVED'; description: string; resolution: string | null; resolutionNote: string | null } | null;
  timeline: {
    createdAt: string;
    enRouteAt: string | null;
    arrivedAt: string | null;
    weighedAt: string | null;
    completedAt: string | null;
    closedAt: string | null;
  };
  cancelReason: string | null;
}

export interface WeighInput {
  items: { materialId: string; weightKg: number; pricePerKg?: number }[];
  scalePhotoKey?: string;
}

export interface Message {
  id: string;
  dealId: string;
  senderId: string;
  body: string;
  createdAt: string;
}

export interface CreateCollectorInput {
  kind: CollectorKind;
  displayName: string;
  companyName?: string;
  tin?: string;
  vehicle: VehicleType;
  serviceRadiusM: number;
  baseLat: number;
  baseLng: number;
}

export type DealActionBody =
  | { action: 'START_ROUTE' }
  | { action: 'ARRIVE'; lat: number; lng: number }
  | { action: 'WEIGH'; input: WeighInput }
  | { action: 'REJECT_WEIGHING'; reason: string }
  | { action: 'CONFIRM' }
  | { action: 'CANCEL'; reason: string }
  | { action: 'MARK_NO_SHOW' }
  | { action: 'OPEN_DISPUTE'; reason: DisputeReason; description: string };
