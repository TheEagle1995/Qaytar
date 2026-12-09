import { App as CapApp } from '@capacitor/app';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppCtx, Ctx, Route, Tab } from './context';
import type { Me } from './api/types';
import { createApi, loadSettings, saveSettings, Settings as SettingsT } from './api/session';
import { Loading, Toasts } from './components/ui';
import { resetMaterialsCache } from './lib/materials';
import { Login, Onboarding } from './screens/Login';
import { CollectorProfileScreen } from './screens/collector/Profile';
import { CollectorSetup } from './screens/collector/Setup';
import { Feed } from './screens/collector/Feed';
import { OfferForm } from './screens/collector/OfferForm';
import { DealDetail } from './screens/shared/DealDetail';
import { Deals } from './screens/shared/Deals';
import { Settings } from './screens/shared/Settings';
import { SupplierHome } from './screens/supplier/Home';
import { NewRequest } from './screens/supplier/NewRequest';
import { RequestDetail } from './screens/supplier/RequestDetail';

type Phase = { k: 'boot' } | { k: 'login' } | { k: 'onboarding'; me: Me } | { k: 'main'; me: Me };

export default function App() {
  const [settings, setSettings] = useState<SettingsT>(loadSettings);
  const api = useMemo(() => createApi(settings), [settings]);
  const [phase, setPhase] = useState<Phase>({ k: 'boot' });
  const [stack, setStack] = useState<Route[]>([]);
  const [tab, setTab] = useState<Tab>('home');
  const [toasts, setToasts] = useState<{ id: number; msg: string; kind: 'ok' | 'err' }[]>([]);
  const toastId = useRef(0);

  const toast = useCallback((msg: string, kind: 'ok' | 'err' = 'ok') => {
    const id = ++toastId.current;
    setToasts((t) => [...t, { id, msg, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'err' ? 4500 : 2500);
  }, []);

  // Sessiyani tiklash
  useEffect(() => {
    resetMaterialsCache();
    if (!api.hasSession) return setPhase({ k: 'login' });
    api
      .me()
      .then((me) => setPhase(me.name ? { k: 'main', me } : { k: 'onboarding', me }))
      .catch(() => setPhase({ k: 'login' }));
  }, [api]);

  // Android "orqaga" tugmasi: stek → tab → ilovadan chiqish
  const stackRef = useRef(stack);
  stackRef.current = stack;
  const tabRef = useRef(tab);
  tabRef.current = tab;
  useEffect(() => {
    const sub = CapApp.addListener('backButton', () => {
      if (document.querySelector('.sheet-bg, .lightbox')) return document.querySelector<HTMLElement>('.sheet-bg, .lightbox')?.click();
      if (stackRef.current.length) return setStack((s) => s.slice(0, -1));
      if (tabRef.current !== 'home') return setTab('home');
      void CapApp.exitApp();
    });
    return () => {
      void sub.then((h) => h.remove());
    };
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [stack.length, tab]);

  if (phase.k === 'boot') return <Loading />;
  if (phase.k === 'login')
    return (
      <>
        <Login
          api={api}
          settings={settings}
          onSettings={setSettings}
          onLoggedIn={(me, isNew) => setPhase(isNew || !me.name ? { k: 'onboarding', me } : { k: 'main', me })}
        />
        <Toasts items={toasts} />
      </>
    );
  if (phase.k === 'onboarding') return <Onboarding api={api} me={phase.me} onDone={(me) => setPhase({ k: 'main', me })} />;

  const me = phase.me;
  const ctx: AppCtx = {
    api,
    me,
    setMe: (m) => setPhase({ k: 'main', me: m }),
    refreshMe: async () => setPhase({ k: 'main', me: await api.me() }),
    push: (r) => setStack((s) => [...s, r]),
    back: () => setStack((s) => s.slice(0, -1)),
    replace: (r) => setStack((s) => [...s.slice(0, -1), r]),
    toast,
    goTab: (t) => {
      setStack([]);
      setTab(t);
    },
    logout: async () => {
      await api.logout();
      setStack([]);
      setTab('home');
      setPhase({ k: 'login' });
    },
    switchMode: () => {
      void api.logout();
      const next: SettingsT = { ...settings, mode: settings.mode === 'demo' ? 'server' : 'demo' };
      saveSettings(next);
      setStack([]);
      setPhase({ k: 'login' });
      setSettings(next);
    },
  };

  const top = stack[stack.length - 1];
  const collector = me.role === 'COLLECTOR';

  let screen: JSX.Element;
  if (top) {
    switch (top.name) {
      case 'newRequest': screen = <NewRequest />; break;
      case 'request': screen = <RequestDetail key={top.id} id={top.id} />; break;
      case 'deal': screen = <DealDetail key={top.id} id={top.id} />; break;
      case 'offer': screen = <OfferForm item={top.item} />; break;
      case 'collectorSetup': screen = <CollectorSetup />; break;
      case 'settings': screen = <Settings />; break;
      default: screen = <SupplierHome />;
    }
  } else if (tab === 'deals') {
    screen = <Deals />;
  } else if (tab === 'profile') {
    screen = collector ? <CollectorProfileScreen /> : <Settings />;
  } else {
    screen = collector ? <Feed /> : <SupplierHome />;
  }

  const tabs: { t: Tab; icon: string; label: string }[] = collector
    ? [{ t: 'home', icon: '🔭', label: 'Lenta' }, { t: 'deals', icon: '🤝', label: 'Bitimlar' }, { t: 'profile', icon: '👤', label: 'Profil' }]
    : [{ t: 'home', icon: '🏠', label: 'So\'rovlar' }, { t: 'deals', icon: '🤝', label: 'Bitimlar' }, { t: 'profile', icon: '⚙', label: 'Sozlamalar' }];

  return (
    <Ctx.Provider value={ctx}>
      <div className={`shell ${top ? 'shell-sub' : ''}`}>
        {api.mode === 'demo' && <div className="demo-ribbon">DEMO</div>}
        {screen}
        {!top && (
          <nav className="tabbar">
            {tabs.map((x) => (
              <button key={x.t} className={tab === x.t ? 'on' : ''} onClick={() => setTab(x.t)}>
                <span>{x.icon}</span>
                <small>{x.label}</small>
              </button>
            ))}
          </nav>
        )}
      </div>
      <Toasts items={toasts} />
    </Ctx.Provider>
  );
}
