import { Api, ApiError } from './contract';
import type {
  CollectorPrice, CollectorProfile, CreateCollectorInput, CreateOfferInput, CreateRequestInput, DealActionBody, DealDetail,
  DealListItem, DealStatus, FeedItem, FilePurpose, Material, Me, Message, MyOffer, OfferView, PickupRequest, ReferencePrice,
  Role, TokenPair, VerificationDoc,
} from './types';

const TOKENS_KEY = 'qaytar.tokens';

/** Haqiqiy backend klienti. 401 → refresh token bilan bir marta qayta urinish (parallel so'rovlar bitta refresh'ni kutadi). */
export class HttpApi implements Api {
  readonly mode = 'server' as const;
  private readonly base: string;
  private tokens: TokenPair | null;
  private refreshing: Promise<boolean> | null = null;
  private readonly imageCache = new Map<string, string>();

  constructor(serverUrl: string) {
    this.base = serverUrl.replace(/\/+$/, '') + '/v1';
    const raw = localStorage.getItem(TOKENS_KEY);
    this.tokens = raw ? (JSON.parse(raw) as TokenPair) : null;
  }

  get hasSession(): boolean {
    return this.tokens !== null;
  }

  private saveTokens(t: TokenPair | null) {
    this.tokens = t;
    if (t) localStorage.setItem(TOKENS_KEY, JSON.stringify({ accessToken: t.accessToken, refreshToken: t.refreshToken }));
    else localStorage.removeItem(TOKENS_KEY);
  }

  private async raw(path: string, init: RequestInit = {}, auth = true): Promise<Response> {
    const headers = new Headers(init.headers);
    if (init.body && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json');
    if (auth && this.tokens) headers.set('Authorization', `Bearer ${this.tokens.accessToken}`);
    let res: Response;
    try {
      res = await fetch(this.base + path, { ...init, headers });
    } catch {
      throw new ApiError('Serverga ulanib bo\'lmadi. Internet va server manzilini tekshiring.', 0);
    }
    if (res.status === 401 && auth && this.tokens && (await this.tryRefresh())) {
      headers.set('Authorization', `Bearer ${this.tokens!.accessToken}`);
      res = await fetch(this.base + path, { ...init, headers });
    }
    return res;
  }

  private tryRefresh(): Promise<boolean> {
    if (!this.refreshing) {
      this.refreshing = (async () => {
        try {
          const res = await fetch(this.base + '/auth/refresh', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ refreshToken: this.tokens?.refreshToken }),
          });
          if (!res.ok) {
            this.saveTokens(null);
            return false;
          }
          this.saveTokens(await res.json());
          return true;
        } catch {
          return false;
        } finally {
          setTimeout(() => (this.refreshing = null), 0);
        }
      })();
    }
    return this.refreshing;
  }

  private async req<T>(path: string, init: RequestInit = {}, auth = true): Promise<T> {
    const res = await this.raw(path, init, auth);
    if (res.status === 204) return undefined as T;
    const text = await res.text();
    const body = text ? JSON.parse(text) : undefined;
    if (!res.ok) {
      const m = body?.message;
      throw new ApiError(Array.isArray(m) ? m.join('; ') : (m ?? `Xato ${res.status}`), res.status);
    }
    return body as T;
  }

  private post<T>(path: string, body?: unknown) {
    return this.req<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });
  }

  async requestOtp(phone: string) {
    return this.req<{ devCode?: string }>('/auth/otp/request', { method: 'POST', body: JSON.stringify({ phone }) }, false);
  }

  async verifyOtp(phone: string, code: string) {
    const r = await this.req<TokenPair & { isNew: boolean }>(
      '/auth/otp/verify',
      { method: 'POST', body: JSON.stringify({ phone, code }) },
      false,
    );
    this.saveTokens(r);
    return { me: await this.me(), isNew: r.isNew };
  }

  async logout() {
    if (this.tokens) await this.req('/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken: this.tokens.refreshToken }) }, false).catch(() => undefined);
    this.saveTokens(null);
  }

  me() {
    return this.req<Me>('/me');
  }

  async updateName(name: string) {
    await this.req('/me', { method: 'PATCH', body: JSON.stringify({ name }) });
  }

  async setRole(role: Exclude<Role, 'ADMIN'>) {
    const r = await this.post<TokenPair>('/me/role', { role });
    this.saveTokens(r);
    return this.me();
  }

  materials() {
    return this.req<Material[]>('/materials', {}, false);
  }

  referencePrices(lat: number, lng: number) {
    return this.req<ReferencePrice[]>(`/prices/reference?lat=${lat}&lng=${lng}`);
  }

  async uploadFile(file: Blob, purpose: FilePurpose) {
    const fd = new FormData();
    fd.append('file', file, 'photo.jpg');
    const r = await this.req<{ key: string }>(`/files?purpose=${purpose}`, { method: 'POST', body: fd });
    return r.key;
  }

  async fileUrl(key: string) {
    const cached = this.imageCache.get(key);
    if (cached) return cached;
    const res = await this.raw(`/files/${key}`);
    if (!res.ok) throw new ApiError('Rasm yuklanmadi', res.status);
    const url = URL.createObjectURL(await res.blob());
    this.imageCache.set(key, url);
    return url;
  }

  createRequest(input: CreateRequestInput) {
    return this.post<PickupRequest>('/requests', input);
  }
  myRequests() {
    return this.req<PickupRequest[]>('/requests/mine');
  }
  getRequest(id: string) {
    return this.req<PickupRequest>(`/requests/${id}`);
  }
  async cancelRequest(id: string) {
    await this.post(`/requests/${id}/cancel`);
  }
  repostRequest(id: string, windowStart: string, windowEnd: string) {
    return this.post<PickupRequest>(`/requests/${id}/repost`, { windowStart, windowEnd });
  }
  offersForRequest(requestId: string) {
    return this.req<OfferView[]>(`/requests/${requestId}/offers`);
  }
  acceptOffer(offerId: string) {
    return this.post<DealDetail>(`/offers/${offerId}/accept`);
  }

  async collectorProfile() {
    try {
      return await this.req<CollectorProfile>('/collector/profile');
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }
  }
  createCollectorProfile(input: CreateCollectorInput) {
    return this.post<CollectorProfile>('/collector/profile', input);
  }
  updateCollectorProfile(input: Partial<CreateCollectorInput> & { isAvailable?: boolean }) {
    return this.req<CollectorProfile>('/collector/profile', { method: 'PATCH', body: JSON.stringify(input) });
  }
  setPrices(items: { materialId: string; pricePerKg: number | null }[]) {
    return this.req<CollectorPrice[]>('/collector/prices', { method: 'PUT', body: JSON.stringify({ items }) });
  }
  async submitVerification(documents: VerificationDoc[]) {
    await this.post('/collector/verification', { documents });
  }
  feed(q: { lat?: number; lng?: number }) {
    const qs = q.lat !== undefined && q.lng !== undefined ? `?lat=${q.lat}&lng=${q.lng}` : '';
    return this.req<FeedItem[]>(`/requests/feed${qs}`);
  }
  async createOffer(requestId: string, input: CreateOfferInput) {
    await this.post(`/requests/${requestId}/offers`, input);
  }
  myOffers() {
    return this.req<MyOffer[]>('/offers/mine');
  }
  async withdrawOffer(offerId: string) {
    await this.post(`/offers/${offerId}/withdraw`);
  }

  deals(status?: DealStatus) {
    return this.req<DealListItem[]>(`/deals${status ? `?status=${status}` : ''}`);
  }
  deal(id: string) {
    return this.req<DealDetail>(`/deals/${id}`);
  }
  dealAction(id: string, b: DealActionBody) {
    switch (b.action) {
      case 'START_ROUTE':
        return this.post<DealDetail>(`/deals/${id}/en-route`);
      case 'ARRIVE':
        return this.post<DealDetail>(`/deals/${id}/arrive`, { lat: b.lat, lng: b.lng });
      case 'WEIGH':
        return this.post<DealDetail>(`/deals/${id}/weigh`, b.input);
      case 'REJECT_WEIGHING':
        return this.post<DealDetail>(`/deals/${id}/reject-weighing`, { reason: b.reason });
      case 'CONFIRM':
        return this.post<DealDetail>(`/deals/${id}/confirm`);
      case 'CANCEL':
        return this.post<DealDetail>(`/deals/${id}/cancel`, { reason: b.reason });
      case 'MARK_NO_SHOW':
        return this.post<DealDetail>(`/deals/${id}/no-show`);
      case 'OPEN_DISPUTE':
        return this.post<DealDetail>(`/deals/${id}/dispute`, { reason: b.reason, description: b.description });
    }
  }
  async rate(dealId: string, stars: number, tags: string[], comment?: string) {
    await this.post(`/deals/${dealId}/rating`, { stars, tags, ...(comment ? { comment } : {}) });
  }
  async messages(dealId: string) {
    return (await this.req<Message[]>(`/deals/${dealId}/messages`)).reverse();
  }
  sendMessage(dealId: string, body: string) {
    return this.post<Message>(`/deals/${dealId}/messages`, { body });
  }
}
