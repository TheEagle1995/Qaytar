import { DealStatus } from '../generated/prisma/enums';

export type DealActor = 'SUPPLIER' | 'COLLECTOR' | 'SYSTEM' | 'ADMIN';

export type DealAction =
  | 'START_ROUTE'
  | 'ARRIVE'
  | 'WEIGH'
  | 'REJECT_WEIGHING'
  | 'CONFIRM'
  | 'AUTO_CONFIRM'
  | 'CANCEL'
  | 'MARK_NO_SHOW'
  | 'OPEN_DISPUTE'
  | 'RESOLVE_COMPLETE'
  | 'RESOLVE_CANCEL';

interface Transition {
  from: readonly DealStatus[];
  to: DealStatus;
  actors: readonly DealActor[];
}

/**
 * Bitim holat mashinasi — yagona haqiqat manbai.
 *
 *  ACCEPTED ─START_ROUTE→ EN_ROUTE ─ARRIVE→ ARRIVED ─WEIGH→ WEIGHED ─CONFIRM/AUTO_CONFIRM→ COMPLETED
 *      │  └──────────ARRIVE──────────────────┘   ▲            │  │                          │
 *      │                                         └REJECT_WEIGH┘  └──────OPEN_DISPUTE──→ DISPUTED ←─(72 soat)
 *      ├─CANCEL→ CANCELLED                                                                  │
 *      └─MARK_NO_SHOW→ NO_SHOW                                  RESOLVE_COMPLETE / RESOLVE_CANCEL (admin)
 */
export const TRANSITIONS: Record<DealAction, Transition> = {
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

export const ACTIVE_DEAL_STATUSES: DealStatus[] = ['ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'WEIGHED', 'DISPUTED'];

export class InvalidTransitionError extends Error {
  constructor(
    readonly status: DealStatus,
    readonly action: DealAction,
    readonly reason: 'STATUS' | 'ACTOR',
  ) {
    super(
      reason === 'STATUS'
        ? `"${action}" amali "${status}" holatida mumkin emas`
        : `"${action}" amalini bu tomon bajara olmaydi`,
    );
  }
}

export function nextStatus(status: DealStatus, action: DealAction, actor: DealActor): DealStatus {
  const t = TRANSITIONS[action];
  if (!t.actors.includes(actor)) throw new InvalidTransitionError(status, action, 'ACTOR');
  if (!t.from.includes(status)) throw new InvalidTransitionError(status, action, 'STATUS');
  return t.to;
}

export function allowedActions(status: DealStatus, actor: DealActor): DealAction[] {
  return (Object.keys(TRANSITIONS) as DealAction[]).filter(
    (a) => TRANSITIONS[a].from.includes(status) && TRANSITIONS[a].actors.includes(actor),
  );
}
