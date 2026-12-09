import { useState } from 'react';
import { useApp, useLoad } from '../../context';
import { ApiError } from '../../api/contract';
import { PhotoStrip } from '../../components/AuthImage';
import { Badge, Button, Card, Empty, ErrorBox, Header, Loading, Segmented } from '../../components/ui';
import { DEAL_STATUS, OFFER_STATUS, ago, distance, kg, som, windowText } from '../../lib/format';
import { currentPosition } from '../../lib/geo';
import { MATERIAL_ICON, useMaterials } from '../../lib/materials';

export function Feed() {
  const { api, push, goTab } = useApp();
  const { name } = useMaterials(api);
  const [tab, setTab] = useState<'feed' | 'offers'>('feed');
  const [here, setHere] = useState<{ lat: number; lng: number } | null>(null);
  const [locMsg, setLocMsg] = useState<string | null>(null);

  const feed = useLoad(() => api.feed(here ?? {}), [here?.lat, here?.lng], 8000);
  const offers = useLoad(() => api.myOffers(), [tab], tab === 'offers' ? 5000 : undefined);

  const notReady = !feed.data && !!feed.error && /tasdiqlangan|profil/i.test(feed.error);

  async function useHere() {
    setLocMsg('Aniqlanmoqda…');
    try {
      setHere(await currentPosition());
      setLocMsg(null);
    } catch (e) {
      setLocMsg((e as Error).message);
    }
  }

  return (
    <>
      <Header
        title="So'rovlar lentasi"
        sub={here ? 'Joriy joylashuv bo\'yicha' : 'Baza nuqtasi bo\'yicha'}
        right={<button className="icon-btn" onClick={() => void useHere()} title="Joriy joylashuv">◎</button>}
      />
      <main className="page">
        <Segmented value={tab} onChange={setTab} options={[{ value: 'feed', label: 'Yangi so\'rovlar' }, { value: 'offers', label: 'Takliflarim' }]} />
        {locMsg && <p className="muted center">{locMsg}</p>}

        {tab === 'feed' ? (
          feed.loading && !feed.data ? (
            <Loading />
          ) : notReady ? (
            <Empty icon="🪪" title="Lenta hali yopiq" text={feed.error ?? ''} action={<Button onClick={() => goTab('profile')}>Profilga o'tish</Button>} />
          ) : feed.error && !feed.data ? (
            <ErrorBox message={feed.error} onRetry={() => void feed.reload()} />
          ) : !feed.data?.length ? (
            <Empty icon="🔭" title="Hozircha yangi so'rov yo'q" text="Radiusingizdagi va narx qo'ygan materiallaringiz bo'yicha so'rovlar shu yerda chiqadi." />
          ) : (
            feed.data.map((f) => (
              <Card key={f.id} onClick={() => push({ name: 'offer', item: f })}>
                <div className="row between">
                  <b className="dist">📍 {distance(f.distanceM)}</b>
                  <div className="row gap-s">
                    {f.kind === 'FREE' && <Badge tone="ok">Bepul</Badge>}
                    {f.offerCount > 0 && <span className="pill-count">{f.offerCount} taklif bor</span>}
                  </div>
                </div>
                <div className="mat-line">
                  {f.items.map((i) => (
                    <span key={i.materialId}>{MATERIAL_ICON[i.materialId]} {name(i.materialId)} · {kg(i.estKg)}</span>
                  ))}
                </div>
                <PhotoStrip keys={f.photoKeys.slice(0, 3)} />
                <div className="meta">
                  <span>🕒 {windowText(f.windowStart, f.windowEnd)}</span>
                </div>
                {f.note && <p className="muted">💬 {f.note}</p>}
              </Card>
            ))
          )
        ) : offers.loading && !offers.data ? (
          <Loading />
        ) : !offers.data?.length ? (
          <Empty icon="📨" title="Taklif yubormagansiz" />
        ) : (
          offers.data.map((o) => (
            <Card key={o.id} onClick={o.deal ? () => push({ name: 'deal', id: o.deal!.id }) : undefined}>
              <div className="row between">
                <Badge tone={o.status === 'ACCEPTED' ? 'ok' : o.status === 'PENDING' ? 'info' : 'muted'}>{OFFER_STATUS[o.status]}</Badge>
                <small className="muted">{ago(o.createdAt)}</small>
              </div>
              <div className="mat-line">
                {o.items.map((i) => (
                  <span key={i.materialId}>{name(i.materialId)}: {som(i.pricePerKg)}/kg</span>
                ))}
              </div>
              {o.deal && <div className="meta"><span>Bitim: {DEAL_STATUS[o.deal.status].label} ›</span></div>}
              {o.status === 'PENDING' && (
                <Button
                  small
                  kind="ghost"
                  onClick={() => void api.withdrawOffer(o.id).then(() => offers.reload(true)).catch((e: ApiError) => alert(e.message))}
                >
                  Qaytarib olish
                </Button>
              )}
            </Card>
          ))
        )}
      </main>
    </>
  );
}
