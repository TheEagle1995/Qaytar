import { useEffect, useState } from 'react';
import type { Api } from '../api/contract';
import type { Material } from '../api/types';

export const MATERIAL_ICON: Record<string, string> = {
  CARDBOARD: '📦', PAPER: '📰', PET: '🧴', FILM: '🛍', HARD_PLASTIC: '🪣', FERROUS: '🔩', ALUMINUM: '🥫', COPPER: '🟠', GLASS: '🍾',
};

let cache: Material[] | null = null;

export function useMaterials(api: Api) {
  const [list, setList] = useState<Material[]>(cache ?? []);
  useEffect(() => {
    if (cache) return;
    api.materials().then((m) => {
      cache = m;
      setList(m);
    }).catch(() => undefined);
  }, [api]);
  const name = (id: string) => list.find((m) => m.id === id)?.nameUz ?? id;
  return { list, name };
}

export function resetMaterialsCache() {
  cache = null;
}
