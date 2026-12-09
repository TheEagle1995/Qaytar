// api/src/deals/deal-state-machine.ts nusxasi — demo rejim va UI tugmalari uchun.
import type { DealAction, DealActor, DealStatus } from '../api/types';

const T: Record<DealAction, { from: DealStatus[]; to: DealStatus; actors: DealActor[] }> = {
  START_ROUTE: { from: ['ACCEPTED'], to: 'EN_ROUTE', actors: ['COLLECTOR'] },
  ARRIVE: { from: ['ACCEPTED', 'EN_ROUTE'], to: 'ARRIVED', actors: ['COLLECTOR'] },
  WEIGH: { from: ['ARRIVED'], to: 'WEIGHED', actors: ['COLLECTOR'] },
  REJECT_WEIGHING: { from: ['WEIGHED'], to: 'ARRIVED', actors: ['SUPPLIER'] },
  CONFIRM: { from: ['WEIGHED'], to: 'COMPLETED', actors: ['SUPPLIER'] },
  AUTO_CONFIRM: { from: ['WEIGHED'], to: 'COMPLETED', actors: ['SYSTEM'] },
  CANCEL: { from: ['ACCEPTED', 'EN_ROUTE', 'ARRIVED'], to: 'CANCELLED', actors: ['SUPPLIER', 'COLLECTOR'] },
  MARK_NO_SHOW: { from: ['ACCEPTED', 'EN_ROUTE'], to: 'NO_SHOW', actors: ['SUPPLIER'] },
  OPEN_DISPUTE: { from: ['WEIGHED', 'COMPLETED'], to: 'DISPUTED', actors: ['SUPPLIER', 'COLLECTOR', 'SYSTEM'] },
  RESOLVE_COMPLETE: { from: ['DISPUTED'], to: 'COMPLETED', actors: ['ADMIN'] },
  RESOLVE_CANCEL: { from: ['DISPUTED'], to: 'CANCELLED', actors: ['ADMIN'] },
};

export function nextStatus(s: DealStatus, a: DealAction, actor: DealActor): DealStatus {
  const t = T[a];
  if (!t.actors.includes(actor)) throw new Error('Bu amalni siz bajara olmaysiz');
  if (!t.from.includes(s)) throw new Error('Bu amal hozirgi holatda mumkin emas');
  return t.to;
}

export function allowedActions(s: DealStatus, actor: DealActor): DealAction[] {
  return (Object.keys(T) as DealAction[]).filter((a) => T[a].from.includes(s) && T[a].actors.includes(actor));
}

export const ACTIVE_STATUSES: DealStatus[] = ['ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'WEIGHED', 'DISPUTED'];
