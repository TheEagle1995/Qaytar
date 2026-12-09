import type { Api } from './contract';
import { DemoApi } from './demo';
import { HttpApi } from './http';

export interface Settings {
  mode: 'demo' | 'server';
  serverUrl: string;
}

const KEY = 'qaytar.settings';

export function loadSettings(): Settings {
  const raw = localStorage.getItem(KEY);
  return raw ? (JSON.parse(raw) as Settings) : { mode: 'demo', serverUrl: '' };
}

export function saveSettings(s: Settings) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export function createApi(s: Settings): Api & { hasSession: boolean } {
  return s.mode === 'server' && s.serverUrl ? new HttpApi(s.serverUrl) : new DemoApi();
}

export function normalizeServerUrl(input: string): string | null {
  const v = input.trim().replace(/\/+$/, '').replace(/\/v1$/, '');
  if (!v) return null;
  const withScheme = /^https?:\/\//.test(v) ? v : `http://${v}`;
  try {
    return new URL(withScheme).origin;
  } catch {
    return null;
  }
}
