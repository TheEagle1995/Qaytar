import { useState } from 'react';
import { useApp, useLoad } from '../../context';
import { Badge, Card, Empty, ErrorBox, Header, Loading, Segmented } from '../../components/ui';
import { ACTIVE_STATUSES } from '../../lib/dealMachine';
import { DEAL_STATUS, ago, som, windowText } from '../../lib/format';
import { MATERIAL_ICON, useMaterials } from '../../lib/materials';

export function Deals() {
  const { api, push } = useApp();
  const { name } = useMaterials(api);
  const [filter, setFilter] = useState<'active' | 'done'>('active');
  const { data, error, loading, reload } = useLoad(() => api.deals(), [], 5000);
  const list = (data ?? []).filter((d) => (filter === 'active' ? ACTIVE_STATUSES.includes(d.status) : !ACTIVE_STATUSES.includes(d.status)));
  const gmv = (data ?? []).filter((d) => d.status === 'COMPLETED').reduce((s, d) => s + (d.totalAmount ?? 0), 0);

  return (
    <>
      <Header title="Bitimlar" right={<button className="icon-btn" onClick={() => void reload()}>⟳</button>} />
      <main className="page">
        <Segmented value={filter} onChange={setFilter} options={[{ value: 'active', label: 'Faol' }, { value: 'done', label: 'Tarix' }]} />
        {filter === 'done' && gmv > 0 && <p className="muted center">Yakunlangan bitimlar jami: <b>{som(gmv)}</b></p>}
        {loading && !data ? (
          <Loading />
        ) : error && !data ? (
          <ErrorBox message={error} onRetry={() => void reload()} />
        ) : !list.length ? (
          <Empty icon={filter === 'active' ? '🤝' : '🗂'} title={filter === 'active' ? 'Faol bitim yo\'q' : 'Tarix bo\'sh'} />
        ) : (
          list.map((d) => (
            <Card key={d.id} onClick={() => push({ name: 'deal', id: d.id })}>
              <div className="row between">
                <Badge tone={DEAL_STATUS[d.status].tone}>{DEAL_STATUS[d.status].label}</Badge>
                <small className="muted">{ago(d.updatedAt)}</small>
              </div>
              <div className="mat-line">
                {d.materials.map((m) => (
                  <span key={m}>{MATERIAL_ICON[m]} {name(m)}</span>
                ))}
              </div>
              <div className="meta">
                <span>{windowText(d.window.start, d.window.end)}</span>
                <span>{d.role === 'SUPPLIER' ? 'Topshiruvchi' : 'Yig\'uvchi'}</span>
                {d.totalAmount !== null && <b>{som(d.totalAmount)}</b>}
              </div>
              <small className="muted">📍 {d.addressText}</small>
            </Card>
          ))
        )}
      </main>
    </>
  );
}
