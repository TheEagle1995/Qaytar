import type { CollectorCard } from '../api/types';
import { VEHICLE_LABEL } from '../lib/format';
import { RatingInline } from './ui';

/** Ishonch signallari bir qarashda: tasdiq, reyting, bitimlar soni, ogohlantirishlar */
export function CollectorBadge({ c }: { c: CollectorCard }) {
  return (
    <div className="col-badge">
      <div className="avatar">{c.kind === 'COMPANY' ? '🏭' : '🧑'}</div>
      <div className="col-info">
        <div className="row gap-s">
          <b>{c.companyName ?? c.displayName}</b>
          {c.verified && <span className="verified" title="Hujjatlari tekshirilgan">✔</span>}
        </div>
        <div className="meta">
          <RatingInline {...c.rating} />
          <span>{c.completedDeals} bitim</span>
          <span>{VEHICLE_LABEL[c.vehicle]}</span>
        </div>
        {(c.noShowCount > 0 || c.priceCutCount > 0 || c.weightFlag) && (
          <div className="flags">
            {c.noShowCount > 0 && <span>⚠ {c.noShowCount} marta kelmagan</span>}
            {c.priceCutCount > 0 && <span>⚠ {c.priceCutCount} marta narx tushirgan</span>}
            {c.weightFlag && <span>⚠ Vazn ko'pincha kam chiqadi</span>}
          </div>
        )}
      </div>
    </div>
  );
}
