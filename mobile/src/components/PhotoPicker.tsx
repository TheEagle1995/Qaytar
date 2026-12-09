import { useRef, useState } from 'react';
import { useApp } from '../context';
import type { FilePurpose } from '../api/types';
import { compressImage } from '../lib/image';
import { AuthImage } from './AuthImage';

/** Kamera/galereya → siqish → yuklash. Natija — fayl kalitlari. */
export function PhotoPicker({
  purpose, keys, onChange, max = 6, label = 'Rasm qo\'shish',
}: {
  purpose: FilePurpose; keys: string[]; onChange: (keys: string[]) => void; max?: number; label?: string;
}) {
  const { api, toast } = useApp();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(0);

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    const list = Array.from(files).slice(0, max - keys.length);
    setBusy(list.length);
    const added: string[] = [];
    for (const f of list) {
      try {
        const blob = await compressImage(f);
        added.push(await api.uploadFile(blob, purpose));
      } catch (e) {
        toast((e as Error).message, 'err');
      } finally {
        setBusy((n) => n - 1);
      }
    }
    onChange([...keys, ...added]);
    if (input.current) input.current.value = '';
  }

  return (
    <div className="photo-picker">
      {keys.map((k) => (
        <div key={k} className="photo-cell">
          <AuthImage fileKey={k} className="photo-thumb" />
          <button type="button" className="photo-del" onClick={() => onChange(keys.filter((x) => x !== k))}>
            ×
          </button>
        </div>
      ))}
      {Array.from({ length: busy }).map((_, i) => (
        <div key={`b${i}`} className="photo-thumb img-ph shimmer" />
      ))}
      {keys.length + busy < max && (
        <button type="button" className="photo-add" onClick={() => input.current?.click()}>
          <span>📷</span>
          <small>{label}</small>
        </button>
      )}
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        multiple={max > 1}
        hidden
        onChange={(e) => void onFiles(e.target.files)}
      />
    </div>
  );
}
