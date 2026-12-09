import { useState } from 'react';
import { useAction, useApp, useLoad } from '../../context';
import type { OfferView } from '../../api/types';
import { Lightbox, PhotoStrip } from '../../components/AuthImage';
import { CollectorBadge } from '../../components/CollectorBadge';
import { Badge, Button, Card, ErrorBox, Header, Loading } from '../../components/ui';
import { DEAL_STATUS, REQUEST_STATUS, UNIT_LABEL, ago, kg, som, time, windowText } from '../../lib/format';
import { MATERIAL_ICON, useMaterials } from '../../lib/materials';

export function RequestDetail({ id }: { id: string }) {
  const { api, back, push, replace } = useApp();
  const { name } = useMaterials(api);
  const { busy, run } = useAction();
  const [photo, setPhoto] = useState<string | null>(null);
  const req = useLoad(() => api.getRequest(id), [id], 4000);
  const offers = useLoad(() => api.offersForRequest(id), [id], 4000);

  if (req.loading && !req.data) return (<><Header title="So'rov" onBack={back} /><Loading /></>);
  if (!req.data) return (<><Header title="So'rov" onBack={back} /><ErrorBox message={req.error ?? 'Topilmadi'} onRetry={() => void req.reload()} /></>);
  const r = req.data;
  const st = r.deal ? DEAL_STATUS[r.deal.status] : REQUEST_STATUS[r.status];

  async function accept(o: OfferView) {
    const who = o.collector.companyName ?? o.collector.displayName;
    if (!window.confirm(`${who} taklifini qabul qilasizmi? Narx qulflanadi, qolgan takliflar rad etiladi.`)) return;
    const d = await run(() => api.acceptOffer(o.id), 'Qabul qilindi — yig\'uvchi xabardor qilindi');
    if (d) replace({ name: 'deal', id: d.id });
  }

  async function cancel() {
    if (!window.confirm('So\'rovni bekor qilasizmi?')) return;
    await run(() => api.cancelRequest(id), 'Bekor qilindi');
    void req.reload();
  }

  async function repost() {
    const start = new Date(Date.now() + 60 * 60_000);
    start.setMinutes(0, 0, 0);
    const end = new Date(start.getTime() + 3 * 3_600_000);
    const n = await run(() => api.repostRequest(id, start.toISOString(), end.toISOString()), 'Qayta joylandi');
    if (n) replace({ name: 'request', id: n.id });
  }

  return (
    <>
      <Header title="So'rov" sub={windowText(r.windowStart, r.windowEnd)} onBack={back} />
      <main className="page">
        <Card>
          <div className="row between">
            <Badge tone={st.tone}>{st.label}</Badge>
            <small className="muted">{ago(r.createdAt)}</small>
          </div>
          <table className="items">
            <tbody>
              {r.items.map((i) => (
                <tr key={i.materialId}>
                  <td>{MATERIAL_ICON[i.materialId]} {name(i.materialId)}</td>
                  <td className="num">{i.estQuantity} {UNIT_LABEL[i.estUnit]}</td>
                  <td className="num muted">≈{kg(i.estKg)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <PhotoStrip keys={r.photoKeys} onOpen={setPhoto} />
          <p className="addr">📍 {r.addressText}</p>
          {r.note && <p className="muted">💬 {r.note}</p>}
          {r.estimate && r.kind === 'SALE' && (
            <div className="estimate">
              Bozor bo'yicha taxmin:{' '}
              <b>
                {som(r.estimate.lines.reduce((s, l) => s + (l.approxLow ?? 0), 0))} – {som(r.estimate.lines.reduce((s, l) => s + (l.approxHigh ?? 0), 0))}
              </b>
            </div>
          )}
          {r.deal && <Button block onClick={() => push({ name: 'deal', id: r.deal!.id })}>Bitimni ochish</Button>}
          {r.status === 'OPEN' && <Button block kind="ghost" busy={busy} onClick={() => void cancel()}>So'rovni bekor qilish</Button>}
          {(r.status === 'EXPIRED' || r.status === 'CANCELLED' || r.deal?.status === 'NO_SHOW') && (
            <Button block kind="secondary" busy={busy} onClick={() => void repost()}>Qayta joylash (1 soatdan keyin, 3 soat)</Button>
          )}
        </Card>

        {r.status === 'OPEN' && (
          <>
            <h2 className="section-title">Takliflar {offers.data?.length ? `(${offers.data.length})` : ''}</h2>
            {!offers.data?.length ? (
              <div className="waiting">
                <span className="pulse" />
                <p>Yaqin atrofdagi yig'uvchilar so'rovingizni ko'rmoqda. Takliflar shu yerda paydo bo'ladi.</p>
              </div>
            ) : (
              offers.data.map((o, idx) => (
                <Card key={o.id} className={idx === 0 ? 'card-best' : ''}>
                  {idx === 0 && offers.data!.length > 1 && <div className="best-tag">Eng yuqori narx</div>}
                  <CollectorBadge c={o.collector} />
                  <table className="items">
                    <tbody>
                      {o.items.map((it) => (
                        <tr key={it.materialId}>
                          <td>{name(it.materialId)}</td>
                          <td className="num"><b>{som(it.pricePerKg)}</b>/kg</td>
                          <td className="num">
                            {it.belowMedian ? (
                              <Badge tone="bad">o'rtachadan past</Badge>
                            ) : it.deviationPct !== null ? (
                              <small className={it.deviationPct >= 0 ? 'up' : 'down'}>{it.deviationPct >= 0 ? '+' : ''}{it.deviationPct}%</small>
                            ) : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {o.message && <p className="quote">“{o.message}”</p>}
                  <div className="row between">
                    <div>
                      <div className="total">{r.kind === 'FREE' ? 'Bepul olib ketadi' : `≈ ${som(o.estimatedTotal)}`}</div>
                      <small className="muted">Keladi: {time(o.etaAt)} gacha</small>
                    </div>
                    <Button busy={busy} onClick={() => void accept(o)}>Qabul qilish</Button>
                  </div>
                </Card>
              ))
            )}
          </>
        )}
      </main>
      <Lightbox fileKey={photo} onClose={() => setPhoto(null)} />
    </>
  );
}
