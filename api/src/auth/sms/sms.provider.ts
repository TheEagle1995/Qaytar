import { Injectable, Logger } from '@nestjs/common';
import { AppConfig } from '../../config/app-config.service';

export abstract class SmsProvider {
  abstract send(phone: string, text: string): Promise<void>;
}

@Injectable()
export class ConsoleSmsProvider extends SmsProvider {
  private readonly log = new Logger('SMS');
  async send(phone: string, text: string): Promise<void> {
    this.log.log(`→ ${phone}: ${text}`);
  }
}

/** Eskiz.uz (notify.eskiz.uz) — O'zbekistondagi asosiy SMS shlyuz. Token 30 kun yashaydi, keshlanadi. */
@Injectable()
export class EskizSmsProvider extends SmsProvider {
  private readonly log = new Logger('Eskiz');
  private token: { value: string; exp: number } | null = null;
  private readonly base = 'https://notify.eskiz.uz/api';

  constructor(private readonly config: AppConfig) {
    super();
  }

  private async getToken(force = false): Promise<string> {
    if (!force && this.token && this.token.exp > Date.now()) return this.token.value;
    const body = new FormData();
    body.set('email', this.config.get('ESKIZ_EMAIL') ?? '');
    body.set('password', this.config.get('ESKIZ_PASSWORD') ?? '');
    const res = await fetch(`${this.base}/auth/login`, { method: 'POST', body });
    if (!res.ok) throw new Error(`Eskiz login failed: ${res.status}`);
    const json = (await res.json()) as { data?: { token?: string } };
    const value = json.data?.token;
    if (!value) throw new Error('Eskiz login: token missing');
    this.token = { value, exp: Date.now() + 25 * 24 * 3_600_000 };
    return value;
  }

  async send(phone: string, text: string): Promise<void> {
    const attempt = async (force: boolean) => {
      const body = new FormData();
      body.set('mobile_phone', phone.replace('+', ''));
      body.set('message', text);
      body.set('from', this.config.get('ESKIZ_FROM'));
      return fetch(`${this.base}/message/sms/send`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${await this.getToken(force)}` },
        body,
      });
    };
    let res = await attempt(false);
    if (res.status === 401) res = await attempt(true);
    if (!res.ok) {
      this.log.error(`send failed ${res.status}: ${await res.text()}`);
      throw new Error('SMS yuborilmadi');
    }
  }
}
