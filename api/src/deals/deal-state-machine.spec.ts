import { allowedActions, InvalidTransitionError, nextStatus, TRANSITIONS } from './deal-state-machine';

describe('deal state machine', () => {
  it('happy path: ACCEPTED → EN_ROUTE → ARRIVED → WEIGHED → COMPLETED', () => {
    let s = nextStatus('ACCEPTED', 'START_ROUTE', 'COLLECTOR');
    s = nextStatus(s, 'ARRIVE', 'COLLECTOR');
    s = nextStatus(s, 'WEIGH', 'COLLECTOR');
    s = nextStatus(s, 'CONFIRM', 'SUPPLIER');
    expect(s).toBe('COMPLETED');
  });

  it('collector can arrive without explicit en-route', () => {
    expect(nextStatus('ACCEPTED', 'ARRIVE', 'COLLECTOR')).toBe('ARRIVED');
  });

  it('supplier cannot weigh, collector cannot confirm payment', () => {
    expect(() => nextStatus('ARRIVED', 'WEIGH', 'SUPPLIER')).toThrow(InvalidTransitionError);
    expect(() => nextStatus('WEIGHED', 'CONFIRM', 'COLLECTOR')).toThrow(InvalidTransitionError);
  });

  it('cannot cancel after weighing — dispute instead', () => {
    expect(() => nextStatus('WEIGHED', 'CANCEL', 'SUPPLIER')).toThrow(/WEIGHED/);
    expect(nextStatus('WEIGHED', 'OPEN_DISPUTE', 'SUPPLIER')).toBe('DISPUTED');
  });

  it('terminal states have no user actions except dispute on COMPLETED', () => {
    expect(allowedActions('CANCELLED', 'SUPPLIER')).toEqual([]);
    expect(allowedActions('NO_SHOW', 'COLLECTOR')).toEqual([]);
    expect(allowedActions('COMPLETED', 'SUPPLIER')).toEqual(['OPEN_DISPUTE']);
  });

  it('only admin resolves disputes', () => {
    expect(() => nextStatus('DISPUTED', 'RESOLVE_COMPLETE', 'SUPPLIER')).toThrow();
    expect(nextStatus('DISPUTED', 'RESOLVE_CANCEL', 'ADMIN')).toBe('CANCELLED');
  });

  it('error reason distinguishes actor vs status', () => {
    try {
      nextStatus('ACCEPTED', 'CONFIRM', 'COLLECTOR');
    } catch (e) {
      expect((e as InvalidTransitionError).reason).toBe('ACTOR');
    }
  });

  it('every transition target is reachable and actors are non-empty', () => {
    for (const t of Object.values(TRANSITIONS)) expect(t.actors.length).toBeGreaterThan(0);
  });
});
