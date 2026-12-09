import { useEffect, useState } from 'react';
import { useAction, useApp, useLoad } from '../../context';
import type { VerificationDoc } from '../../api/types';
import { PhotoPicker } from '../../components/PhotoPicker';
import { Badge, Button, Card, Empty, ErrorBox, Header, Loading, RatingInline } from '../../components/ui';
import { VEHICLE_LABEL, VERIFICATION_LABEL, som } from '../../lib/format';
import { TASHKENT_DEFAULT } from '../../lib/geo';
import { MATERIAL_ICON, useMaterials } from '../../lib/materials';

export function CollectorProfileScreen() {
  const { api, me, push, refreshMe } = useApp();
  const { list: materials } = useMaterials(api);
  const { busy, run } = useAction();
  const profile = useLoad(() => api.collectorProfile(), [], 6000);
  const [refs, setRefs] = useState<Record<string, { low: number | null; high: number | null }>>({});
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const [docs, setDocs] = useState<Record<string, string[]>>({});

  const p = profile.data;

  useEffect(() => {
    if (!p || dirty) return;
    setPrices(Object.fromEntries((p.prices ?? []).map((x) => [x.materialId, String(x.pricePerKg)])));
  }, [p, dirty]);

  useEffect(() => {
    const at = p ? { lat: p.baseLat, lng: p.baseLng } : TASHKENT_DEFAULT;
    api.referencePrices(at.lat, at.lng).then((r) => setRefs(Object.fromEntries(r.map((x) => [x.materialId, { low: x.low, high: x.high }])))).catch(() => undefined);
  }, [api, p?.baseLat, p?.baseLng]); // eslint-disable-line react-hooks/exhaustive-deps

  if (profile.loading && !profile.data) return (<><Header title="Profil" /><Loading /></>);
  if (profile.error && !p) return (<><Header title="Profil" /><ErrorBox message={profile.error} onRetry={() => void profile.reload()} /></>);
  if (!p)
    return (
      <>
        <Header title="Profil" right={<button className="icon-btn" onClick={() => push({ name: 'settings' })}>⚙</button>} />
        <main className="page">
          <Empty icon="🚚" title="Yig'uvchi profilini yarating" text="Transport, xizmat hududi va narxlaringiz — shundan keyin so'rovlar lentasi ochiladi." action={<Button onClick={() => push({ name: 'collectorSetup' })}>Profil yaratish</Button>} />
        </main>
      </>
    );

  async function savePrices() {
    const items = materials.map((m) => {
      const v = prices[m.id]?.trim();
      return { materialId: m.id, pricePerKg: v ? Math.round(Number(v)) : null };
    }).filter((i) => i.pricePerKg !== null || (p!.prices ?? []).some((x) => x.materialId === i.materialId));
    if (items.some((i) => i.pricePerKg !== null && (isNaN(i.pricePerKg) || i.pricePerKg < 0))) return;
    if ((await run(() => api.setPrices(items), 'Narxlar saqlandi')) !== false) {
      setDirty(false);
      void profile.reload(true);
    }
  }

  const needed: VerificationDoc['kind'][] = p.kind === 'INDIVIDUAL' ? ['PASSPORT', 'SELFIE'] : ['TIN_CERTIFICATE', 'PASSPORT'];
  const DOC_LABEL: Record<string, string> = { PASSPORT: 'Pasport (ID karta)', SELFIE: 'Pasport bilan selfi', TIN_CERTIFICATE: 'STIR guvohnomasi' };

  async function submitDocs() {
    const documents = needed.flatMap((k) => (docs[k] ?? []).map((fileKey) => ({ kind: k, fileKey })));
    if ((await run(() => api.submitVerification(documents), 'Hujjatlar yuborildi')) !== false) {
      void profile.reload(true);
      void refreshMe();
    }
  }

  const vTone = p.verificationStatus === 'VERIFIED' ? 'ok' : p.verificationStatus === 'REJECTED' ? 'bad' : p.verificationStatus === 'PENDING' ? 'warn' : 'muted';

  return (
    <>
      <Header title={p.companyName ?? p.displayName} sub={me.phone} right={<button className="icon-btn" onClick={() => push({ name: 'settings' })}>⚙</button>} />
      <main className="page">
        <Card>
          <div className="row between">
            <Badge tone={vTone}>{VERIFICATION_LABEL[p.verificationStatus]}</Badge>
            <RatingInline {...me.rating} />
          </div>
          <div className="meta">
            <span>{VEHICLE_LABEL[p.vehicle]}</span>
            <span>Radius {(p.serviceRadiusM / 1000).toFixed(0)} km</span>
            <span>{p.completedDeals} bitim</span>
          </div>
          {p.verificationNote && <p className="muted">{p.verificationNote}</p>}
          <label className="toggle">
            <input
              type="checkbox"
              checked={p.isAvailable}
              onChange={(e) => void run(() => api.updateCollectorProfile({ isAvailable: e.target.checked })).then(() => profile.reload(true))}
            />
            <span>Hozir buyurtma olaman</span>
          </label>
        </Card>

        {(p.verificationStatus === 'NONE' || p.verificationStatus === 'REJECTED') && (
          <Card>
            <h3>Hujjatlarni tasdiqlash</h3>
            <p className="muted">Tasdiqlanmaguncha so'rovlar lentasi yopiq. Hujjatlar faqat moderatorga ko'rinadi.</p>
            {needed.map((k) => (
              <div key={k} className="doc-row">
                <b>{DOC_LABEL[k]}</b>
                <PhotoPicker purpose="VERIFICATION" max={1} keys={docs[k] ?? []} onChange={(keys) => setDocs((d) => ({ ...d, [k]: keys }))} label="Yuklash" />
              </div>
            ))}
            <Button block busy={busy} disabled={needed.some((k) => !(docs[k]?.length))} onClick={() => void submitDocs()}>Tekshiruvga yuborish</Button>
          </Card>
        )}

        <Card>
          <div className="row between">
            <h3>Narx ro'yxatim (so'm/kg)</h3>
            {dirty && <Button small busy={busy} onClick={() => void savePrices()}>Saqlash</Button>}
          </div>
          <p className="muted">Taklif berganda shu narxlar avtomatik qo'yiladi. Bo'sh qoldirilgan material — qabul qilmayman. Kuniga 1 marta o'zgartirish mumkin.</p>
          {materials.map((m) => (
            <div key={m.id} className="price-row">
              <span>{MATERIAL_ICON[m.id]} {m.nameUz}</span>
              <input
                className="input price"
                inputMode="numeric"
                placeholder="—"
                value={prices[m.id] ?? ''}
                onChange={(e) => {
                  setDirty(true);
                  setPrices((x) => ({ ...x, [m.id]: e.target.value.replace(/\D/g, '') }));
                }}
              />
              <small className="muted">{refs[m.id]?.high ? `${som(refs[m.id].low)}–${som(refs[m.id].high)}` : ''}</small>
            </div>
          ))}
          {dirty && <Button block busy={busy} onClick={() => void savePrices()}>Narxlarni saqlash</Button>}
        </Card>
      </main>
    </>
  );
}
