import { ReactNode, useEffect, useState } from 'react';

export function Header({ title, onBack, right, sub }: { title: string; onBack?: () => void; right?: ReactNode; sub?: string }) {
  return (
    <header className="hdr">
      {onBack ? (
        <button className="hdr-back" onClick={onBack} aria-label="Orqaga">
          ‹
        </button>
      ) : (
        <span className="hdr-logo">♻</span>
      )}
      <div className="hdr-title">
        <h1>{title}</h1>
        {sub && <small>{sub}</small>}
      </div>
      <div className="hdr-right">{right}</div>
    </header>
  );
}

export function Button({
  children, onClick, kind = 'primary', busy, disabled, block, type = 'button', small,
}: {
  children: ReactNode; onClick?: () => void; kind?: 'primary' | 'secondary' | 'danger' | 'ghost'; busy?: boolean;
  disabled?: boolean; block?: boolean; type?: 'button' | 'submit'; small?: boolean;
}) {
  return (
    <button
      type={type}
      className={`btn btn-${kind}${block ? ' btn-block' : ''}${small ? ' btn-sm' : ''}`}
      onClick={onClick}
      disabled={disabled || busy}
    >
      {busy ? <span className="spin" /> : children}
    </button>
  );
}

export function Badge({ tone, children }: { tone: 'info' | 'warn' | 'ok' | 'bad' | 'muted'; children: ReactNode }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

export function Card({ children, onClick, className = '' }: { children: ReactNode; onClick?: () => void; className?: string }) {
  return (
    <div className={`card ${onClick ? 'card-tap' : ''} ${className}`} onClick={onClick}>
      {children}
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    // <label> emas: ichida bir nechta tugma (chip) bo'lsa, sarlavhani bosish birinchisini tanlab yuboradi
    <div className="field" role="group" aria-label={label}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="seg">
      {options.map((o) => (
        <button key={o.value} type="button" className={o.value === value ? 'seg-on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Empty({ icon = '📭', title, text, action }: { icon?: string; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

export function Loading() {
  return (
    <div className="loading">
      <span className="spin spin-dark" />
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="errbox">
      <p>{message}</p>
      {onRetry && <Button kind="secondary" small onClick={onRetry}>Qayta urinish</Button>}
    </div>
  );
}

export function Stars({ value, onChange, size = 28 }: { value: number; onChange?: (v: number) => void; size?: number }) {
  return (
    <div className="stars" style={{ fontSize: size }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <button key={i} type="button" disabled={!onChange} onClick={() => onChange?.(i)} className={i <= value ? 'on' : ''}>
          ★
        </button>
      ))}
    </div>
  );
}

export function RatingInline({ avg, count }: { avg: number | null; count: number }) {
  return <span className="rating-inline">{avg === null ? 'Yangi' : `★ ${avg.toFixed(1)}`} <small>({count})</small></span>;
}

/** Pastdan chiqadigan oyna — sabab kiritish, tasdiqlash */
export function Sheet({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  if (!open) return null;
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-grip" />
        <h3>{title}</h3>
        {children}
      </div>
    </div>
  );
}

export function ReasonSheet({
  open, title, placeholder, confirmLabel, danger, onClose, onSubmit, presets = [],
}: {
  open: boolean; title: string; placeholder: string; confirmLabel: string; danger?: boolean; presets?: string[];
  onClose: () => void; onSubmit: (reason: string) => Promise<unknown>;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setText('');
  }, [open]);
  return (
    <Sheet open={open} title={title} onClose={onClose}>
      {presets.length > 0 && (
        <div className="chips">
          {presets.map((p) => (
            <button key={p} type="button" className={`chip ${text === p ? 'chip-on' : ''}`} onClick={() => setText(p)}>
              {p}
            </button>
          ))}
        </div>
      )}
      <textarea className="input" rows={3} value={text} placeholder={placeholder} onChange={(e) => setText(e.target.value)} />
      <div className="row gap">
        <Button kind="ghost" onClick={onClose}>Yopish</Button>
        <Button
          kind={danger ? 'danger' : 'primary'}
          busy={busy}
          disabled={text.trim().length < 3}
          onClick={async () => {
            setBusy(true);
            try {
              await onSubmit(text.trim());
            } finally {
              setBusy(false);
            }
          }}
        >
          {confirmLabel}
        </Button>
      </div>
    </Sheet>
  );
}

export function Toasts({ items }: { items: { id: number; msg: string; kind: 'ok' | 'err' }[] }) {
  return (
    <div className="toasts">
      {items.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`}>
          {t.msg}
        </div>
      ))}
    </div>
  );
}
