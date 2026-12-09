import { useEffect, useMemo, useState } from 'react';
import { useAction, useApp } from '../../context';
import type { FeedItem } from '../../api/types';
import { PhotoStrip, Lightbox } from '../../components/AuthImage';
import { Button, Card, Field, Header } from '../../components/ui';
import { UNIT_LABEL, distance, kg, som, time, windowText } from '../../lib/format';
import { MATERIAL_ICON, useMaterials } from '../../lib/materials';

export function OfferForm({ item }: { item: FeedItem }) {
  const { api, back } = useApp();
  const { name } = useMaterials(api);
  const { busy, run } = useAction();
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);

  // Kelish vaqti: oraliq ichida 30 daqiqalik qadamlar
  const etaOptions = useMemo(() => {
    const out: Date[] = [];
    const start = Math.max(new Date(item.windowStart).getTime(), Date.now() + 15 * 60_000);
    const end = new Date(item.windowEnd).getTime();
    for (let t = Math.ceil(start / 1_800_000) * 1_800_000; t <= end; t += 1_800_000) out.push(new Date(t));
    return out;
  }, [item]);
  const [eta, setEta] = useState<string>('');

  useEffect(() => {
    if (etaOptions.length && !eta) setEta(etaOptions[0].toISOString());
  }, [etaOptions, eta]);

  useEffect(() => {
    api.collectorProfile().then((p) => {
      const mine = Object.fromEntries((p?.prices ?? []).map((x) => [x.materialId, String(x.pricePerKg)]));
      setPrices(Object.fromEntries(item.items.map((i) => [i.materialId, mine[i.materialId] ?? ''])));
    }).catch(() => undefined);
  }, [api, item]);

  const free = item.kind === 'FREE';
  const total = item.items.reduce((s, i) => s + i.estKg * (Number(prices[i.materialId]) || 0), 0);
  const valid = !!eta && (free || item.items.every((i) => prices[i.materialId] !== '' && prices[i.materialId] !== undefined));

  async function submit() {
    const ok = await run(
      () => api.createOffer(item.id, {
        etaAt: eta,
        message: message.trim() || undefined,
        prices: free ? undefined : item.items.map((i) => ({ materialId: i.materialId, pricePerKg: Number(prices[i.materialId]) })),
      }),
      'Taklif yuborildi',
    );
    if (ok !== false) back();
  }

  return (
    <>
      <Header title="Taklif berish" sub={`${distance(item.distanceM)} · ${windowText(item.windowStart, item.windowEnd)}`} onBack={back} />
      <main className="page form">
        <Card>
          <PhotoStrip keys={item.photoKeys} onOpen={setPhoto} />
          {item.note && <p className="muted">💬 {item.note}</p>}
          <p className="muted">Aniq manzil va telefon taklifingiz qabul qilingach ochiladi.</p>
        </Card>

        <Card>
          <h3>{free ? 'Bepul olib ketish' : 'Narxingiz (so\'m/kg)'}</h3>
          {item.items.map((i) => (
            <div key={i.materialId} className="price-row">
              <span>
                {MATERIAL_ICON[i.materialId]} {name(i.materialId)}
                <small className="muted"> · {i.estQuantity} {UNIT_LABEL[i.estUnit]} (≈{kg(i.estKg)})</small>
              </span>
              {!free && (
                <input
                  className="input price"
                  inputMode="numeric"
                  value={prices[i.materialId] ?? ''}
                  onChange={(e) => setPrices((p) => ({ ...p, [i.materialId]: e.target.value.replace(/\D/g, '') }))}
                />
              )}
            </div>
          ))}
          {!free && <div className="estimate">Taxminiy to'lovingiz: <b>{som(total)}</b></div>}
        </Card>

        <Field label="Qachon borasiz?">
          {etaOptions.length ? (
            <div className="chips">
              {etaOptions.map((d) => (
                <button key={d.toISOString()} type="button" className={`chip ${eta === d.toISOString() ? 'chip-on' : ''}`} onClick={() => setEta(d.toISOString())}>
                  {time(d.toISOString())}
                </button>
              ))}
            </div>
          ) : (
            <p className="warn">Vaqt oralig'i tugagan</p>
          )}
        </Field>
        <Field label="Xabar (ixtiyoriy)">
          <input className="input" value={message} placeholder="Masalan: tarozim bor, 20 daqiqada boraman" onChange={(e) => setMessage(e.target.value)} />
        </Field>
        <Button block busy={busy} disabled={!valid} onClick={() => void submit()}>Taklif yuborish</Button>
      </main>
      <Lightbox fileKey={photo} onClose={() => setPhoto(null)} />
    </>
  );
}
