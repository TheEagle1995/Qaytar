import { useEffect, useMemo, useState } from 'react';
import { useAction, useApp } from '../../context';
import type { QuantityUnit, ReferencePrice, RequestKind } from '../../api/types';
import { MapPicker } from '../../components/MapPicker';
import { PhotoPicker } from '../../components/PhotoPicker';
import { Button, Field, Header, Segmented } from '../../components/ui';
import { UNIT_HINT, UNIT_LABEL, kg, som } from '../../lib/format';
import { TASHKENT_DEFAULT } from '../../lib/geo';
import { MATERIAL_ICON, useMaterials } from '../../lib/materials';

const UNIT_KG: Record<QuantityUnit, number> = { KG: 1, BAG: 5, BOX: 0.5, PIECE: 0.03 };
const LAST_LOC = 'qaytar.lastLocation';

interface Line {
  materialId: string;
  qty: string;
  unit: QuantityUnit;
}

function dayOffset(d: number) {
  const x = new Date();
  x.setDate(x.getDate() + d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function NewRequest() {
  const { api, back, replace } = useApp();
  const { list: materials, name } = useMaterials(api);
  const { busy, run } = useAction();

  const saved = localStorage.getItem(LAST_LOC);
  const initial = saved ? (JSON.parse(saved) as { lat: number; lng: number; address: string }) : null;

  const [kind, setKind] = useState<RequestKind>('SALE');
  const [lines, setLines] = useState<Line[]>([]);
  const [photos, setPhotos] = useState<string[]>([]);
  const [loc, setLoc] = useState(initial ? { lat: initial.lat, lng: initial.lng } : TASHKENT_DEFAULT);
  const [address, setAddress] = useState(initial?.address ?? '');
  const [note, setNote] = useState('');
  const [dayIdx, setDayIdx] = useState(new Date().getHours() >= 18 ? 1 : 0);
  const [startHour, setStartHour] = useState(() => Math.min(20, Math.max(8, new Date().getHours() + 1)));
  const [duration, setDuration] = useState(3);
  const [refs, setRefs] = useState<ReferencePrice[]>([]);

  useEffect(() => {
    const t = setTimeout(() => api.referencePrices(loc.lat, loc.lng).then(setRefs).catch(() => undefined), 400);
    return () => clearTimeout(t);
  }, [api, loc.lat, loc.lng]);

  const hours = useMemo(() => {
    const minHour = dayIdx === 0 ? new Date().getHours() + 1 : 7;
    return Array.from({ length: 22 - Math.max(7, minHour) }, (_, i) => Math.max(7, minHour) + i).filter((h) => h <= 21);
  }, [dayIdx]);

  useEffect(() => {
    if (hours.length && !hours.includes(startHour)) setStartHour(hours[0]);
  }, [hours, startHour]);

  const toggle = (id: string) =>
    setLines((ls) => (ls.some((l) => l.materialId === id) ? ls.filter((l) => l.materialId !== id) : [...ls, { materialId: id, qty: '', unit: id === 'CARDBOARD' ? 'BAG' : 'KG' }]));

  const estimate = lines.map((l) => {
    const estKg = (parseFloat(l.qty.replace(',', '.')) || 0) * UNIT_KG[l.unit];
    const r = refs.find((x) => x.materialId === l.materialId);
    return { ...l, estKg, low: r?.low != null ? estKg * r.low : null, high: r?.high != null ? estKg * r.high : null, ref: r };
  });
  const totalKg = estimate.reduce((s, e) => s + e.estKg, 0);
  const low = estimate.reduce((s, e) => s + (e.low ?? 0), 0);
  const high = estimate.reduce((s, e) => s + (e.high ?? 0), 0);

  const windowStart = new Date(dayOffset(dayIdx).getTime() + startHour * 3_600_000);
  const windowEnd = new Date(windowStart.getTime() + duration * 3_600_000);
  const valid = lines.length > 0 && estimate.every((e) => e.estKg > 0) && photos.length > 0 && address.trim().length >= 3 && hours.length > 0;

  async function submit() {
    localStorage.setItem(LAST_LOC, JSON.stringify({ ...loc, address }));
    const r = await run(() =>
      api.createRequest({
        kind,
        lat: loc.lat,
        lng: loc.lng,
        addressText: address.trim(),
        note: note.trim() || undefined,
        windowStart: windowStart.toISOString(),
        windowEnd: windowEnd.toISOString(),
        items: estimate.map((e) => ({ materialId: e.materialId, estQuantity: parseFloat(e.qty.replace(',', '.')), estUnit: e.unit })),
        photoKeys: photos,
      }), 'So\'rov joylandi — takliflarni kuting',
    );
    if (r) replace({ name: 'request', id: r.id });
  }

  return (
    <>
      <Header title="Yangi so'rov" onBack={back} />
      <main className="page form">
        <Segmented
          value={kind}
          onChange={setKind}
          options={[
            { value: 'SALE', label: '💰 Sotaman' },
            { value: 'FREE', label: '🎁 Bepul beraman' },
          ]}
        />

        <section>
          <h2>1. Nima topshirasiz?</h2>
          <div className="mat-grid">
            {materials.map((m) => (
              <button key={m.id} type="button" className={`mat-btn ${lines.some((l) => l.materialId === m.id) ? 'on' : ''}`} onClick={() => toggle(m.id)}>
                <span>{MATERIAL_ICON[m.id]}</span>
                {m.nameUz}
              </button>
            ))}
          </div>
          {estimate.map((l) => (
            <div key={l.materialId} className="qty-row">
              <b>{MATERIAL_ICON[l.materialId]} {name(l.materialId)}</b>
              <input
                className="input qty"
                inputMode="decimal"
                placeholder="0"
                value={l.qty}
                onChange={(e) => setLines((ls) => ls.map((x) => (x.materialId === l.materialId ? { ...x, qty: e.target.value } : x)))}
              />
              <select
                className="input unit"
                value={l.unit}
                onChange={(e) => setLines((ls) => ls.map((x) => (x.materialId === l.materialId ? { ...x, unit: e.target.value as QuantityUnit } : x)))}
              >
                {(Object.keys(UNIT_LABEL) as QuantityUnit[]).map((u) => (
                  <option key={u} value={u}>
                    {UNIT_LABEL[u]} {UNIT_HINT[u] && `(${UNIT_HINT[u]})`}
                  </option>
                ))}
              </select>
              {kind === 'SALE' && l.ref?.median != null && (
                <small className="ref-hint">
                  Hududda ~{som(l.ref.low)}–{som(l.ref.high)}/kg {l.ref.source === 'SEED' && '· taxminiy'}
                </small>
              )}
            </div>
          ))}
          {lines.length > 0 && (
            <div className="estimate">
              <div>Jami ≈ <b>{kg(totalKg)}</b></div>
              {kind === 'SALE' && high > 0 && <div>Taxminiy daromad: <b>{som(low)} – {som(high)}</b></div>}
              {totalKg > 0 && totalKg < 10 && <div className="warn">10 kg dan kam — yig'uvchi kelmasligi mumkin. "Bepul beraman" variantini ko'rib chiqing.</div>}
            </div>
          )}
        </section>

        <section>
          <h2>2. Rasm (majburiy)</h2>
          <p className="muted">Yig'uvchi rasmga qarab narx aytadi. Hammasi ko'rinsin.</p>
          <PhotoPicker purpose="REQUEST_PHOTO" keys={photos} onChange={setPhotos} />
        </section>

        <section>
          <h2>3. Manzil</h2>
          <MapPicker value={loc} onChange={setLoc} />
          <Field label="Manzil tavsifi" hint="Faqat tanlangan yig'uvchiga ko'rinadi">
            <input className="input" value={address} placeholder="Ko'cha, uy, mo'ljal" onChange={(e) => setAddress(e.target.value)} />
          </Field>
          <Field label="Izoh (ixtiyoriy)">
            <input className="input" value={note} placeholder="Masalan: orqa eshikdan, 2-qavat" onChange={(e) => setNote(e.target.value)} />
          </Field>
        </section>

        <section>
          <h2>4. Qachon olib ketsin?</h2>
          <Segmented
            value={String(dayIdx)}
            onChange={(v) => setDayIdx(Number(v))}
            options={[
              { value: '0', label: 'Bugun' },
              { value: '1', label: 'Ertaga' },
              { value: '2', label: 'Indinga' },
            ]}
          />
          {hours.length === 0 ? (
            <p className="warn">Bugun uchun vaqt qolmadi — ertangi kunni tanlang.</p>
          ) : (
            <div className="row gap">
              <Field label="Boshlanishi">
                <select className="input" value={startHour} onChange={(e) => setStartHour(Number(e.target.value))}>
                  {hours.map((h) => (
                    <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>
                  ))}
                </select>
              </Field>
              <Field label="Oraliq">
                <select className="input" value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
                  {[1, 2, 3, 4, 6].map((d) => (
                    <option key={d} value={d}>{d} soat</option>
                  ))}
                </select>
              </Field>
            </div>
          )}
        </section>

        <Button block busy={busy} disabled={!valid} onClick={() => void submit()}>
          So'rovni joylash
        </Button>
        {!valid && <p className="muted center">Material, miqdor, rasm va manzilni kiriting</p>}
      </main>
    </>
  );
}
