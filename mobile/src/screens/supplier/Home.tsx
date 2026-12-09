import { useApp, useLoad } from '../../context';
import { PhotoStrip } from '../../components/AuthImage';
import { Badge, Button, Card, Empty, ErrorBox, Header, Loading } from '../../components/ui';
import { DEAL_STATUS, REQUEST_STATUS, kg, windowText } from '../../lib/format';
import { MATERIAL_ICON, useMaterials } from '../../lib/materials';

export function SupplierHome() {
  const { api, me, push } = useApp();
  const { name } = useMaterials(api);
  const { data, error, loading, reload } = useLoad(() => api.myRequests(), [], 5000);

  return (
    <>
      <Header title={me.name ?? 'Qaytar'} sub="Mening so'rovlarim" right={<button className="icon-btn" onClick={() => void reload()}>⟳</button>} />
      <main className="page">
        {loading && !data ? (
          <Loading />
        ) : error && !data ? (
          <ErrorBox message={error} onRetry={() => void reload()} />
        ) : !data?.length ? (
          <Empty
            icon="♻️"
            title="Hali so'rov yo'q"
            text="Karton, plastik yoki metallni rasmga oling — yaqin yig'uvchilar narx taklif qiladi."
            action={<Button onClick={() => push({ name: 'newRequest' })}>Birinchi so'rovni yaratish</Button>}
          />
        ) : (
          data.map((r) => {
            const st = r.deal ? DEAL_STATUS[r.deal.status] : REQUEST_STATUS[r.status];
            const totalKg = r.items.reduce((s, i) => s + i.estKg, 0);
            return (
              <Card key={r.id} onClick={() => push(r.deal ? { name: 'deal', id: r.deal.id } : { name: 'request', id: r.id })}>
                <div className="row between">
                  <Badge tone={st.tone}>{st.label}</Badge>
                  {r.status === 'OPEN' && (r.offerCount ?? 0) > 0 && <span className="pill-count">{r.offerCount} taklif</span>}
                </div>
                <div className="mat-line">
                  {r.items.map((i) => (
                    <span key={i.materialId}>
                      {MATERIAL_ICON[i.materialId]} {name(i.materialId)}
                    </span>
                  ))}
                </div>
                <PhotoStrip keys={r.photoKeys.slice(0, 3)} />
                <div className="meta">
                  <span>≈ {kg(totalKg)}</span>
                  <span>{windowText(r.windowStart, r.windowEnd)}</span>
                  {r.kind === 'FREE' && <span>Bepul</span>}
                </div>
              </Card>
            );
          })
        )}
      </main>
      {!!data?.length && (
        <button className="fab" onClick={() => push({ name: 'newRequest' })}>
          ＋ Yangi so'rov
        </button>
      )}
    </>
  );
}
