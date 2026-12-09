import { useState } from 'react';
import { useAction, useApp } from '../../context';
import { DemoApi } from '../../api/demo';
import { loadSettings } from '../../api/session';
import { Button, Card, Field, Header, RatingInline } from '../../components/ui';
import { formatPhone } from '../../lib/format';

export function Settings() {
  const { api, me, setMe, back, logout, switchMode, goTab } = useApp();
  const { busy, run } = useAction();
  const [name, setName] = useState(me.name ?? '');
  const settings = loadSettings();
  const otherRole = me.role === 'SUPPLIER' ? 'COLLECTOR' : 'SUPPLIER';

  return (
    <>
      <Header title="Sozlamalar" onBack={back} />
      <main className="page form">
        <Card>
          <div className="row between">
            <b>{formatPhone(me.phone)}</b>
            <RatingInline {...me.rating} />
          </div>
          <Field label="Ism">
            <div className="row gap">
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
              <Button small kind="secondary" busy={busy} disabled={name.trim().length < 2 || name === me.name} onClick={() => void run(async () => { await api.updateName(name); setMe(await api.me()); }, 'Saqlandi')}>
                Saqlash
              </Button>
            </div>
          </Field>
        </Card>

        <Card>
          <h3>Rol</h3>
          <p className="muted">Hozir: <b>{me.role === 'SUPPLIER' ? 'Topshiruvchi' : me.role === 'COLLECTOR' ? 'Yig\'uvchi' : 'Admin'}</b>. Test uchun ikkala tomonni ham sinab ko'ring.</p>
          {me.role !== 'ADMIN' && (
            <Button
              block
              kind="secondary"
              busy={busy}
              onClick={() =>
                void run(async () => {
                  setMe(await api.setRole(otherRole));
                  goTab('home');
                }, otherRole === 'COLLECTOR' ? 'Endi yig\'uvchisiz' : 'Endi topshiruvchisiz')
              }
            >
              {otherRole === 'COLLECTOR' ? '🚚 Yig\'uvchi sifatida ishlash' : '🏪 Topshiruvchi sifatida ishlash'}
            </Button>
          )}
        </Card>

        <Card>
          <h3>Rejim</h3>
          <p className="muted">
            {api.mode === 'demo' ? 'Demo — ma\'lumotlar faqat shu telefonda, qarama-qarshi tomon simulyatsiya qilinadi.' : `Server: ${settings.serverUrl}`}
          </p>
          <Button block kind="ghost" onClick={switchMode}>{api.mode === 'demo' ? 'Haqiqiy serverga ulanish' : 'Demo rejimga o\'tish'}</Button>
          {api.mode === 'demo' && (
            <Button
              block
              kind="ghost"
              onClick={() => {
                if (!window.confirm('Demo ma\'lumotlari o\'chiriladi. Davom etasizmi?')) return;
                DemoApi.reset();
                window.location.reload();
              }}
            >
              Demo ma'lumotlarini tozalash
            </Button>
          )}
        </Card>

        <Button block kind="danger" onClick={() => void logout()}>Chiqish</Button>
        <p className="muted center">Qaytar v0.1.0 · test versiyasi</p>
      </main>
    </>
  );
}
