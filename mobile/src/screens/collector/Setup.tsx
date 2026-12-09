import { useState } from 'react';
import { useAction, useApp } from '../../context';
import type { CollectorKind, VehicleType } from '../../api/types';
import { MapPicker } from '../../components/MapPicker';
import { Button, Field, Header, Segmented } from '../../components/ui';
import { VEHICLE_LABEL } from '../../lib/format';
import { TASHKENT_DEFAULT } from '../../lib/geo';

export function CollectorSetup() {
  const { api, me, back, refreshMe } = useApp();
  const { busy, run } = useAction();
  const [kind, setKind] = useState<CollectorKind>('INDIVIDUAL');
  const [displayName, setDisplayName] = useState(me.name ?? '');
  const [companyName, setCompanyName] = useState('');
  const [tin, setTin] = useState('');
  const [vehicle, setVehicle] = useState<VehicleType>('VAN');
  const [radiusKm, setRadiusKm] = useState(5);
  const [base, setBase] = useState(TASHKENT_DEFAULT);

  const valid = displayName.trim().length >= 2 && (kind === 'INDIVIDUAL' || (companyName.trim().length >= 2 && /^\d{9}$/.test(tin)));

  async function save() {
    const ok = await run(
      () =>
        api.createCollectorProfile({
          kind, displayName: displayName.trim(), vehicle, serviceRadiusM: radiusKm * 1000, baseLat: base.lat, baseLng: base.lng,
          ...(kind === 'COMPANY' ? { companyName: companyName.trim(), tin } : {}),
        }),
      'Profil yaratildi. Endi narxlar va hujjatlar',
    );
    if (ok) {
      await refreshMe();
      back();
    }
  }

  return (
    <>
      <Header title="Yig'uvchi profili" onBack={back} />
      <main className="page form">
        <Segmented value={kind} onChange={setKind} options={[{ value: 'INDIVIDUAL', label: 'Yakka shaxs' }, { value: 'COMPANY', label: 'Korxona (MChJ)' }]} />
        <Field label="Ko'rinadigan ism">
          <input className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
        </Field>
        {kind === 'COMPANY' && (
          <>
            <Field label="Korxona nomi">
              <input className="input" value={companyName} placeholder="EkoRecycle MChJ" onChange={(e) => setCompanyName(e.target.value)} />
            </Field>
            <Field label="STIR" hint="9 ta raqam">
              <input className="input" inputMode="numeric" maxLength={9} value={tin} onChange={(e) => setTin(e.target.value.replace(/\D/g, ''))} />
            </Field>
          </>
        )}
        <Field label="Transport">
          <div className="chips">
            {(Object.keys(VEHICLE_LABEL) as VehicleType[]).map((v) => (
              <button key={v} type="button" className={`chip ${vehicle === v ? 'chip-on' : ''}`} onClick={() => setVehicle(v)}>
                {VEHICLE_LABEL[v]}
              </button>
            ))}
          </div>
        </Field>
        <Field label={`Xizmat radiusi: ${radiusKm} km`}>
          <input type="range" min={1} max={30} value={radiusKm} onChange={(e) => setRadiusKm(Number(e.target.value))} />
        </Field>
        <Field label="Baza nuqtasi" hint="Lenta shu nuqta atrofida ko'rsatiladi (yoki joriy joylashuvingiz bo'yicha)">
          <MapPicker value={base} onChange={setBase} radiusM={radiusKm * 1000} height={240} />
        </Field>
        <Button block busy={busy} disabled={!valid} onClick={() => void save()}>Saqlash</Button>
      </main>
    </>
  );
}
