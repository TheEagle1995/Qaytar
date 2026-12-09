import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Api } from './api/contract';
import type { FeedItem, Me } from './api/types';

export type Route =
  | { name: 'home' }
  | { name: 'newRequest' }
  | { name: 'request'; id: string }
  | { name: 'deal'; id: string }
  | { name: 'offer'; item: FeedItem }
  | { name: 'collectorSetup' }
  | { name: 'settings' };

export interface AppCtx {
  api: Api;
  me: Me;
  setMe: (m: Me) => void;
  refreshMe: () => Promise<void>;
  push: (r: Route) => void;
  back: () => void;
  replace: (r: Route) => void;
  toast: (msg: string, kind?: 'ok' | 'err') => void;
  logout: () => Promise<void>;
  switchMode: () => void;
  goTab: (tab: Tab) => void;
}

export type Tab = 'home' | 'deals' | 'profile';

export const Ctx = createContext<AppCtx | null>(null);

export function useApp(): AppCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('AppCtx missing');
  return c;
}

/** So'rov + yuklanish/xato holati. intervalMs — jonli yangilanish (bitim holati, takliflar). */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[], intervalMs?: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  const reload = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      setData(await fnRef.current());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
    if (!intervalMs) return;
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void reload(true);
    }, intervalMs);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { data, error, loading, reload, setData };
}

/** Tugma bosilganda: bajarilish holati + xatoni toast'ga chiqarish */
export function useAction() {
  const { toast } = useApp();
  const [busy, setBusy] = useState(false);
  const run = useCallback(
    /** Xato bo'lsa `false` qaytaradi (void amallar muvaffaqiyatda `undefined` qaytargani uchun `!== false` bilan tekshiring) */
    async <T,>(fn: () => Promise<T>, okMsg?: string): Promise<T | false> => {
      setBusy(true);
      try {
        const r = await fn();
        if (okMsg) toast(okMsg, 'ok');
        return r;
      } catch (e) {
        toast((e as Error).message, 'err');
        return false;
      } finally {
        setBusy(false);
      }
    },
    [toast],
  );
  return { busy, run };
}
