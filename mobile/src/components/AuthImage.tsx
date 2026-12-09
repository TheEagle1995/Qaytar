import { useEffect, useState } from 'react';
import { useApp } from '../context';

/** Backend rasmlari Bearer token talab qiladi — blob orqali yuklab, object URL ko'rsatamiz */
export function AuthImage({ fileKey, className, onClick }: { fileKey: string; className?: string; onClick?: () => void }) {
  const { api } = useApp();
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    api.fileUrl(fileKey).then((u) => alive && setSrc(u)).catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [api, fileKey]);
  if (failed) return <div className={`img-ph ${className ?? ''}`}>🖼</div>;
  if (!src) return <div className={`img-ph shimmer ${className ?? ''}`} />;
  return <img src={src} className={className} onClick={onClick} alt="" />;
}

export function PhotoStrip({ keys, onOpen }: { keys: string[]; onOpen?: (k: string) => void }) {
  if (!keys.length) return null;
  return (
    <div className="photo-strip">
      {keys.map((k) => (
        <AuthImage key={k} fileKey={k} className="photo-thumb" onClick={() => onOpen?.(k)} />
      ))}
    </div>
  );
}

export function Lightbox({ fileKey, onClose }: { fileKey: string | null; onClose: () => void }) {
  if (!fileKey) return null;
  return (
    <div className="lightbox" onClick={onClose}>
      <AuthImage fileKey={fileKey} className="lightbox-img" />
    </div>
  );
}
