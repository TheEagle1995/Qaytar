import { useState } from 'react';
import type { Api } from '../api/contract';
import type { Me } from '../api/types';
import { normalizeServerUrl, saveSettings, Settings } from '../api/session';
import { Button, Field, Segmented } from '../components/ui';
import { normalizePhone } from '../lib/format';

export function Login({
  api, settings, onSettings, onLoggedIn,
}: {
  api: Api; settings: Settings; onSettings: (s: Settings) => void; onLoggedIn: (me: Me, isNew: boolean) => void;
}) {
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState<string | null>(null);
  const [server, setServer] = useState(settings.serverUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const normalized = normalizePhone(phone);

  function changeMode(mode: Settings['mode']) {
    const next = { ...settings, mode };
    saveSettings(next);
    onSettings(next);
    setStep('phone');
    setError(null);
  }

  function applyServer() {
    const url = normalizeServerUrl(server);
    if (!url) return setError('Server manzili noto\'g\'ri. Masalan: http://192.168.0.10:3000');
    const next = { mode: 'server' as const, serverUrl: url };
    saveSettings(next);
    onSettings(next);
    setError(null);
  }

  async function sendCode() {
    if (!normalized) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api.requestOtp(normalized);
      setDevCode(r.devCode ?? null);
      setStep('code');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    if (!normalized) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api.verifyOtp(normalized, code);
      onLoggedIn(r.me, r.isNew);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const serverReady = settings.mode === 'demo' || (settings.serverUrl && normalizeServerUrl(server) === settings.serverUrl);

  return (
    <div className="login">
      <div className="login-hero">
        <div className="login-logo">♻</div>
        <h1>Qaytar</h1>
        <p>Karton, plastik, metallni sotish — yig'uvchi o'zi keladi</p>
      </div>

      <div className="login-card">
        <Segmented
          value={settings.mode}
          onChange={changeMode}
          options={[
            { value: 'demo', label: 'Demo (serversiz)' },
            { value: 'server', label: 'Server' },
          ]}
        />

        {settings.mode === 'demo' ? (
          <p className="note">Demo rejim: hamma narsa telefon ichida. Yig'uvchi/topshiruvchi tomoni avtomatik javob beradi. Kod: <b>111111</b></p>
        ) : (
          <Field label="Server manzili" hint="Backend ishlayotgan kompyuter IP'si yoki domen">
            <div className="row gap">
              <input className="input" inputMode="url" placeholder="http://192.168.0.10:3000" value={server} onChange={(e) => setServer(e.target.value)} />
              <Button kind="secondary" small onClick={applyServer}>Saqlash</Button>
            </div>
          </Field>
        )}

        {step === 'phone' ? (
          <>
            <Field label="Telefon raqam">
              <div className="phone-input">
                <span>+998</span>
                <input
                  className="input"
                  inputMode="tel"
                  autoFocus
                  placeholder="90 123 45 67"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && void sendCode()}
                />
              </div>
            </Field>
            <Button block busy={busy} disabled={!normalized || !serverReady} onClick={() => void sendCode()}>
              Kod olish
            </Button>
          </>
        ) : (
          <>
            <Field label={`${normalized} raqamiga yuborilgan kod`} hint={devCode ? `Test kodi: ${devCode}` : undefined}>
              <input
                className="input input-code"
                inputMode="numeric"
                maxLength={6}
                autoFocus
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                onKeyDown={(e) => e.key === 'Enter' && code.length === 6 && void verify()}
              />
            </Field>
            <Button block busy={busy} disabled={code.length !== 6} onClick={() => void verify()}>
              Kirish
            </Button>
            <button className="link" onClick={() => setStep('phone')}>Raqamni o'zgartirish</button>
          </>
        )}
        {error && <p className="err">{error}</p>}
      </div>
    </div>
  );
}

export function Onboarding({ api, me, onDone }: { api: Api; me: Me; onDone: (me: Me) => void }) {
  const [name, setName] = useState(me.name ?? '');
  const [role, setRole] = useState<'SUPPLIER' | 'COLLECTOR'>(me.role === 'COLLECTOR' ? 'COLLECTOR' : 'SUPPLIER');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api.updateName(name.trim());
      const updated = role !== me.role ? await api.setRole(role) : await api.me();
      onDone(updated);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <div className="login-hero small">
        <h1>Xush kelibsiz!</h1>
        <p>Ilovadan qanday foydalanasiz?</p>
      </div>
      <div className="login-card">
        <div className="role-cards">
          <button className={`role-card ${role === 'SUPPLIER' ? 'on' : ''}`} onClick={() => setRole('SUPPLIER')}>
            <span>🏪</span>
            <b>Topshiraman</b>
            <small>Do'kon, kafe, ombor yoki uy — chiqindini sotaman</small>
          </button>
          <button className={`role-card ${role === 'COLLECTOR' ? 'on' : ''}`} onClick={() => setRole('COLLECTOR')}>
            <span>🚚</span>
            <b>Yig'aman</b>
            <small>Yig'uvchi yoki qayta ishlash korxonasi — sotib olaman</small>
          </button>
        </div>
        <Field label={role === 'SUPPLIER' ? 'Ismingiz yoki do\'kon nomi' : 'Ismingiz'}>
          <input className="input" value={name} placeholder={role === 'SUPPLIER' ? 'Masalan: Baraka do\'koni' : 'Masalan: Akmal'} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Button block busy={busy} disabled={name.trim().length < 2} onClick={() => void save()}>
          Davom etish
        </Button>
        {error && <p className="err">{error}</p>}
      </div>
    </div>
  );
}
