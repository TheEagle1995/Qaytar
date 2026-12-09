import { useEffect, useRef, useState } from 'react';
import { useAction, useApp, useLoad } from '../../context';
import type { DealAction, DealActionBody, DealDetail as Deal, DisputeReason } from '../../api/types';
import { AuthImage, Lightbox, PhotoStrip } from '../../components/AuthImage';
import { CollectorBadge } from '../../components/CollectorBadge';
import { PhotoPicker } from '../../components/PhotoPicker';
import { Badge, Button, Card, ErrorBox, Header, Loading, RatingInline, ReasonSheet, Sheet, Stars } from '../../components/ui';
import {
  COLLECTOR_TAGS, DEAL_STATUS, DISPUTE_REASONS, SUPPLIER_TAGS, formatPhone, kg, som, time, windowText,
} from '../../lib/format';
import { currentPosition, haversine } from '../../lib/geo';
import { MATERIAL_ICON } from '../../lib/materials';

const STEPS = [
  { s: 'ACCEPTED', label: 'Qabul' },
  { s: 'EN_ROUTE', label: 'Yo\'lda' },
  { s: 'ARRIVED', label: 'Keldi' },
  { s: 'WEIGHED', label: 'Tortildi' },
  { s: 'COMPLETED', label: 'Yakun' },
] as const;

export function DealDetail({ id }: { id: string }) {
  const { api, back } = useApp();
  const { busy, run } = useAction();
  const { data: d, error, loading, reload, setData } = useLoad(() => api.deal(id), [id], 4000);
  const [sheet, setSheet] = useState<null | 'cancel' | 'reject' | 'dispute'>(null);
  const [photo, setPhoto] = useState<string | null>(null);

  if (loading && !d) return (<><Header title="Bitim" onBack={back} /><Loading /></>);
  if (!d) return (<><Header title="Bitim" onBack={back} /><ErrorBox message={error ?? 'Topilmadi'} onRetry={() => void reload()} /></>);

  const can = (a: DealAction) => d.allowedActions.includes(a);
  const act = async (body: DealActionBody, ok?: string) => {
    const r = await run(() => api.dealAction(d.id, body), ok);
    if (r) setData(r);
    return r;
  };

  const st = DEAL_STATUS[d.status];
  const stepIdx = STEPS.findIndex((x) => x.s === d.status);
  const isSupplier = d.role === 'SUPPLIER';
  const counterpartPhone = isSupplier ? d.collector?.phone : d.supplier.phone;

  async function arrive() {
    let pos = { lat: d!.request.lat, lng: d!.request.lng };
    if (api.mode === 'server') {
      try {
        pos = await currentPosition();
      } catch (e) {
        return alert(`${(e as Error).message}. "Yetib keldim" uchun GPS kerak.`);
      }
      const dist = haversine(pos.lat, pos.lng, d!.request.lat, d!.request.lng);
      if (dist > 300 && !window.confirm(`Manzilgacha ~${Math.round(dist)} m. Server 300 m dan uzoqni qabul qilmaydi. Baribir yuborilsinmi?`)) return;
    }
    await act({ action: 'ARRIVE', ...pos }, 'Topshiruvchiga xabar berildi');
  }

  return (
    <>
      <Header title="Bitim" sub={windowText(d.request.windowStart, d.request.windowEnd)} onBack={back} right={<button className="icon-btn" onClick={() => void reload()}>⟳</button>} />
      <main className="page">
        <Card>
          <div className="row between">
            <Badge tone={st.tone}>{st.label}</Badge>
            {d.kind === 'FREE' && <Badge tone="ok">Bepul</Badge>}
          </div>
          {stepIdx >= 0 && (
            <div className="steps">
              {STEPS.map((x, i) => (
                <div key={x.s} className={`step ${i <= stepIdx ? 'done' : ''} ${i === stepIdx ? 'cur' : ''}`}>
                  <span />
                  <small>{x.label}</small>
                </div>
              ))}
            </div>
          )}
          <Guidance d={d} />
        </Card>

        {/* Qarama-qarshi tomon */}
        <Card>
          {isSupplier && d.collector ? (
            <CollectorBadge c={d.collector} />
          ) : (
            <div className="col-badge">
              <div className="avatar">🏪</div>
              <div className="col-info">
                <b>{d.supplier.name ?? 'Topshiruvchi'}</b>
                <div className="meta"><RatingInline {...d.supplier.rating} /></div>
              </div>
            </div>
          )}
          {counterpartPhone && (
            <div className="row gap">
              <a className="btn btn-secondary btn-sm" href={`tel:${counterpartPhone}`}>📞 {formatPhone(counterpartPhone)}</a>
            </div>
          )}
        </Card>

        <Card>
          <p className="addr">📍 {d.request.addressText}</p>
          {d.request.note && <p className="muted">💬 {d.request.note}</p>}
          <a className="btn btn-ghost btn-sm" href={`geo:${d.request.lat},${d.request.lng}?q=${d.request.lat},${d.request.lng}`}>🗺 Xaritada ochish</a>
          <PhotoStrip keys={d.request.photoKeys} onOpen={setPhoto} />
        </Card>

        <Card>
          <h3>Materiallar</h3>
          <table className="items">
            <thead>
              <tr><th>Material</th><th className="num">Vazn</th><th className="num">Narx/kg</th><th className="num">Summa</th></tr>
            </thead>
            <tbody>
              {d.items.map((i) => (
                <tr key={i.materialId} className={i.priceCut ? 'row-warn' : ''}>
                  <td>{MATERIAL_ICON[i.materialId]} {i.nameUz}</td>
                  <td className="num">{i.weightKg !== null ? kg(i.weightKg) : <span className="muted">≈{kg(i.estKg)}</span>}</td>
                  <td className="num">
                    {i.priceCut ? (<><s className="muted">{som(i.lockedPricePerKg)}</s><br /><b className="down">{som(i.finalPricePerKg)}</b></>) : som(i.finalPricePerKg ?? i.lockedPricePerKg)}
                  </td>
                  <td className="num">{som(i.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {d.totalAmount !== null && <div className="total right">Jami: {som(d.totalAmount)}</div>}
          {d.scalePhotoKey && (
            <div className="scale">
              <small className="muted">Tarozi ko'rsatkichi:</small>
              <AuthImage fileKey={d.scalePhotoKey} className="scale-img" onClick={() => setPhoto(d.scalePhotoKey)} />
            </div>
          )}
        </Card>

        {can('WEIGH') && <WeighForm d={d} busy={busy} onSubmit={(input) => act({ action: 'WEIGH', input }, 'Vazn yuborildi — topshiruvchi tasdig\'i kutilmoqda')} />}

        {isSupplier && d.status === 'WEIGHED' && (
          <Card className={d.priceChangePending ? 'card-warn' : 'card-best'}>
            {d.priceChangePending ? (
              <p><b>⚠ Yig'uvchi narxni kelishilgandan pastga tushirdi.</b> Rozi bo'lsangiz tasdiqlang, aks holda rad eting — u kelishilgan narxda qayta tortishi kerak. Rad etish uning reytingiga yoziladi.</p>
            ) : (
              <p>Vazn va summani tekshiring. <b>{som(d.totalAmount)}</b> naqd qo'lingizga tekkach tasdiqlang.</p>
            )}
            <Button block busy={busy} onClick={() => void act({ action: 'CONFIRM' }, 'Bitim yakunlandi')}>✅ Pulni oldim — tasdiqlayman</Button>
            <Button block kind="ghost" onClick={() => setSheet('reject')}>Rozi emasman — qayta tortsin</Button>
            {d.supplierConfirmDue && !d.priceChangePending && <small className="muted center">Javob bermasangiz {windowText(d.supplierConfirmDue, d.supplierConfirmDue).split('–')[0]} da avtomatik tasdiqlanadi</small>}
          </Card>
        )}

        {d.dispute && (
          <Card className="card-warn">
            <h3>Nizo: {DISPUTE_REASONS[d.dispute.reason]}</h3>
            <p>{d.dispute.description}</p>
            {d.dispute.status === 'RESOLVED' ? <p><b>Hal qilindi:</b> {d.dispute.resolutionNote}</p> : <p className="muted">Moderator ko'rib chiqmoqda. Tarozi rasmi, chat va bitim jurnali tekshiriladi.</p>}
          </Card>
        )}

        {d.cancelReason && <Card><p className="muted">Sabab: {d.cancelReason}</p></Card>}

        <div className="actions">
          {can('START_ROUTE') && <Button block busy={busy} onClick={() => void act({ action: 'START_ROUTE' }, 'Topshiruvchi xabardor')}>🚚 Yo'lga chiqdim</Button>}
          {can('ARRIVE') && <Button block busy={busy} kind={can('START_ROUTE') ? 'secondary' : 'primary'} onClick={() => void arrive()}>📍 Yetib keldim</Button>}
          {can('MARK_NO_SHOW') && (
            <Button
              block
              kind="ghost"
              busy={busy}
              onClick={() => window.confirm('Yig\'uvchi kelmadimi? Bu uning hisobiga yoziladi va so\'rov qayta ochiladi.') && void act({ action: 'MARK_NO_SHOW' }, 'Belgilandi')}
            >
              Kelmadi
            </Button>
          )}
          {can('CANCEL') && <Button block kind="ghost" onClick={() => setSheet('cancel')}>Bitimni bekor qilish</Button>}
          {can('OPEN_DISPUTE') && <Button block kind="ghost" onClick={() => setSheet('dispute')}>Muammo bor — nizo ochish</Button>}
        </div>

        {d.canRate && <RateCard d={d} onDone={() => void reload(true)} />}

        <Chat dealId={d.id} myRole={d.role} />
      </main>

      <ReasonSheet
        open={sheet === 'cancel'}
        title="Bekor qilish sababi"
        placeholder="Sabab"
        confirmLabel="Bekor qilish"
        danger
        presets={isSupplier ? ['Rejalar o\'zgardi', 'Boshqa yig\'uvchiga berdim', 'Material qolmadi'] : ['Mashina buzildi', 'Ulgurmayman', 'Manzil juda uzoq']}
        onClose={() => setSheet(null)}
        onSubmit={async (reason) => {
          if (await act({ action: 'CANCEL', reason }, 'Bekor qilindi')) setSheet(null);
        }}
      />
      <ReasonSheet
        open={sheet === 'reject'}
        title="Nima noto'g'ri?"
        placeholder="Masalan: narx kelishilgandan past"
        confirmLabel="Qayta tortsin"
        presets={['Narx kelishilgandan past', 'Vazn kam ko\'rsatildi', 'Hamma material tortilmadi']}
        onClose={() => setSheet(null)}
        onSubmit={async (reason) => {
          if (await act({ action: 'REJECT_WEIGHING', reason }, 'Yig\'uvchiga qaytarildi')) setSheet(null);
        }}
      />
      <DisputeSheet open={sheet === 'dispute'} onClose={() => setSheet(null)} onSubmit={async (reason, description) => {
        if (await act({ action: 'OPEN_DISPUTE', reason, description }, 'Nizo ochildi')) setSheet(null);
      }} />
      <Lightbox fileKey={photo} onClose={() => setPhoto(null)} />
    </>
  );
}

function Guidance({ d }: { d: Deal }) {
  const sup = d.role === 'SUPPLIER';
  const g: Partial<Record<Deal['status'], string>> = sup
    ? {
        ACCEPTED: 'Yig\'uvchi tanlandi, narx qulflandi. U yo\'lga chiqqanda xabar keladi.',
        EN_ROUTE: 'Yig\'uvchi yo\'lda. Materialni tayyorlab qo\'ying.',
        ARRIVED: 'Yig\'uvchi yetib keldi. Tortishni kuzating — tarozi ko\'rsatkichini o\'zingiz ham ko\'ring.',
        COMPLETED: 'Bitim yakunlandi. Rahmat!',
      }
    : {
        ACCEPTED: `Taklifingiz qabul qilindi! ${time(d.request.windowStart)}–${time(d.request.windowEnd)} oralig'ida boring.`,
        EN_ROUTE: 'Manzilga yetganda "Yetib keldim" ni bosing (GPS tekshiriladi).',
        ARRIVED: 'Har bir materialni torting, tarozi rasmini oling va vaznni kiriting.',
        WEIGHED: 'Naqd to\'lang. Topshiruvchi "Pulni oldim" ni bosgach bitim yakunlanadi.',
        COMPLETED: 'Bitim yakunlandi. Rahmat!',
      };
  const text = g[d.status];
  return text ? <p className="guide">{text}</p> : null;
}

function WeighForm({ d, busy, onSubmit }: { d: Deal; busy: boolean; onSubmit: (input: { items: { materialId: string; weightKg: number; pricePerKg?: number }[]; scalePhotoKey?: string }) => Promise<unknown> }) {
  const [w, setW] = useState<Record<string, string>>({});
  const [p, setP] = useState<Record<string, string>>({});
  const [changePrice, setChangePrice] = useState(false);
  const [photos, setPhotos] = useState<string[]>([]);
  const free = d.kind === 'FREE';

  const items = d.items.map((i) => {
    const weightKg = parseFloat((w[i.materialId] ?? '').replace(',', '.'));
    const price = changePrice && p[i.materialId] ? Number(p[i.materialId]) : i.lockedPricePerKg;
    return { i, weightKg, price, amount: isNaN(weightKg) ? 0 : Math.round(weightKg * (free ? 0 : price)) };
  });
  const valid = items.every((x) => !isNaN(x.weightKg) && x.weightKg >= 0) && items.some((x) => x.weightKg > 0) && (free || photos.length > 0);
  const anyCut = !free && items.some((x) => x.price < x.i.lockedPricePerKg);

  return (
    <Card className="card-best">
      <h3>⚖ Tortish natijasi</h3>
      {items.map(({ i, price }) => (
        <div key={i.materialId} className="weigh-row">
          <span>{MATERIAL_ICON[i.materialId]} {i.nameUz}<small className="muted"> · taxmin {kg(i.estKg)}</small></span>
          <div className="row gap-s">
            <input className="input qty" inputMode="decimal" placeholder="kg" value={w[i.materialId] ?? ''} onChange={(e) => setW((x) => ({ ...x, [i.materialId]: e.target.value }))} />
            {changePrice && !free ? (
              <input className="input qty" inputMode="numeric" placeholder={String(i.lockedPricePerKg)} value={p[i.materialId] ?? ''} onChange={(e) => setP((x) => ({ ...x, [i.materialId]: e.target.value.replace(/\D/g, '') }))} />
            ) : (
              !free && <small className="muted">{som(price)}/kg</small>
            )}
          </div>
        </div>
      ))}
      {!free && (
        <label className="toggle">
          <input type="checkbox" checked={changePrice} onChange={(e) => setChangePrice(e.target.checked)} />
          <span>Narxni o'zgartirish (sifat kelishilganidan farq qilsa)</span>
        </label>
      )}
      {anyCut && <p className="warn">Narxni tushirsangiz topshiruvchi qayta tasdiqlashi kerak. Rad etsa — reytingingizga yoziladi.</p>}
      <div className="estimate">Jami to'lov: <b>{som(items.reduce((s, x) => s + x.amount, 0))}</b> · {kg(items.reduce((s, x) => s + (isNaN(x.weightKg) ? 0 : x.weightKg), 0))}</div>
      {!free && (
        <>
          <small className="field-label">Tarozi ko'rsatkichi rasmi (majburiy)</small>
          <PhotoPicker purpose="SCALE_PHOTO" max={1} keys={photos} onChange={setPhotos} label="Tarozi" />
        </>
      )}
      <Button
        block
        busy={busy}
        disabled={!valid}
        onClick={() =>
          void onSubmit({
            items: items.map((x) => ({ materialId: x.i.materialId, weightKg: x.weightKg, ...(changePrice && !free && p[x.i.materialId] ? { pricePerKg: x.price } : {}) })),
            scalePhotoKey: photos[0],
          })
        }
      >
        Vaznni yuborish
      </Button>
    </Card>
  );
}

function RateCard({ d, onDone }: { d: Deal; onDone: () => void }) {
  const { api } = useApp();
  const { busy, run } = useAction();
  const [stars, setStars] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [comment, setComment] = useState('');
  const options = d.role === 'SUPPLIER' ? SUPPLIER_TAGS : COLLECTOR_TAGS;
  return (
    <Card>
      <h3>{d.role === 'SUPPLIER' ? 'Yig\'uvchini baholang' : 'Topshiruvchini baholang'}</h3>
      <Stars value={stars} onChange={setStars} size={36} />
      <div className="chips">
        {Object.entries(options).map(([k, label]) => (
          <button key={k} type="button" className={`chip ${tags.includes(k) ? 'chip-on' : ''}`} onClick={() => setTags((t) => (t.includes(k) ? t.filter((x) => x !== k) : [...t, k]))}>
            {label}
          </button>
        ))}
      </div>
      <input className="input" placeholder="Izoh (ixtiyoriy)" value={comment} onChange={(e) => setComment(e.target.value)} />
      <Button block busy={busy} disabled={!stars} onClick={() => void run(() => api.rate(d.id, stars, tags, comment.trim() || undefined), 'Rahmat!').then(onDone)}>Yuborish</Button>
    </Card>
  );
}

function DisputeSheet({ open, onClose, onSubmit }: { open: boolean; onClose: () => void; onSubmit: (r: DisputeReason, d: string) => Promise<void> }) {
  const [reason, setReason] = useState<DisputeReason>('WEIGHT_MISMATCH');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Sheet open={open} title="Nizo ochish" onClose={onClose}>
      <div className="chips">
        {Object.entries(DISPUTE_REASONS).map(([k, label]) => (
          <button key={k} type="button" className={`chip ${reason === k ? 'chip-on' : ''}`} onClick={() => setReason(k as DisputeReason)}>
            {label}
          </button>
        ))}
      </div>
      <textarea className="input" rows={4} placeholder="Nima bo'ldi? Batafsil yozing (kamida 10 belgi)" value={text} onChange={(e) => setText(e.target.value)} />
      <Button
        block
        kind="danger"
        busy={busy}
        disabled={text.trim().length < 10}
        onClick={async () => {
          setBusy(true);
          try {
            await onSubmit(reason, text.trim());
          } finally {
            setBusy(false);
          }
        }}
      >
        Nizo ochish
      </Button>
    </Sheet>
  );
}

function Chat({ dealId, myRole }: { dealId: string; myRole: Deal['role'] }) {
  const { api, me } = useApp();
  const { data, reload } = useLoad(() => api.messages(dealId), [dealId], 4000);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [data?.length]);
  if (myRole === 'ADMIN') return null;

  async function send() {
    if (!text.trim()) return;
    setSending(true);
    try {
      await api.sendMessage(dealId, text.trim());
      setText('');
      await reload(true);
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setSending(false);
    }
  }

  return (
    <Card>
      <h3>💬 Chat</h3>
      <div className="chat">
        {!data?.length && <p className="muted center">Xabarlar yo'q</p>}
        {data?.map((m) => (
          <div key={m.id} className={`msg ${m.senderId === me.id ? 'mine' : ''}`}>
            <span>{m.body}</span>
            <small>{time(m.createdAt)}</small>
          </div>
        ))}
        <div ref={end} />
      </div>
      <div className="row gap">
        <input className="input" value={text} placeholder="Xabar yozing…" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void send()} />
        <Button small busy={sending} disabled={!text.trim()} onClick={() => void send()}>➤</Button>
      </div>
    </Card>
  );
}
