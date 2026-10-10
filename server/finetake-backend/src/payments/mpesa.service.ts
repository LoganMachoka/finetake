import { BadGatewayException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Env } from '../config/env';

export interface StkPushResult { merchantRequestId: string; checkoutRequestId: string }
export interface StkQueryResult { resultCode: number; resultDesc: string }

/** Thin Daraja client. Secrets are never logged. All calls have hard timeouts. */
@Injectable()
export class MpesaService {
  private readonly log = new Logger(MpesaService.name);
  private token?: { value: string; exp: number };
  private readonly base: string;

  constructor(private readonly config: ConfigService<Env, true>) {
    this.base = config.get('MPESA_ENV', { infer: true }) === 'production' ? 'https://api.safaricom.co.ke' : 'https://sandbox.safaricom.co.ke';
  }

  private get(k: keyof Env) { return this.config.get(k, { infer: true }) as string; }

  static normalisePhone(raw: string): string {
    const d = raw.replace(/\D/g, '');
    if (d.startsWith('254')) return d;
    return '254' + d.replace(/^0/, '');
  }

  callbackUrl() {
    return `${this.get('MPESA_CALLBACK_BASE_URL').replace(/\/$/, '')}/api/v1/payments/mpesa/callback/${this.get('MPESA_CALLBACK_SECRET')}`;
  }

  private async accessToken(): Promise<string> {
    if (this.token && this.token.exp > Date.now() + 30_000) return this.token.value;
    const auth = Buffer.from(`${this.get('MPESA_CONSUMER_KEY')}:${this.get('MPESA_CONSUMER_SECRET')}`).toString('base64');
    const res = await fetch(`${this.base}/oauth/v1/generate?grant_type=client_credentials`, { headers: { Authorization: `Basic ${auth}` }, signal: AbortSignal.timeout(15_000) }).catch(() => null);
    if (!res?.ok) { this.log.error(`Daraja auth failed (${res?.status ?? 'network'})`); throw new BadGatewayException('Payment provider unavailable'); }
    const j = (await res.json()) as { access_token: string; expires_in: string };
    this.token = { value: j.access_token, exp: Date.now() + Number(j.expires_in) * 1000 };
    return this.token.value;
  }

  private stamp() {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`;
  }
  private password(ts: string) {
    return Buffer.from(`${this.get('MPESA_SHORTCODE')}${this.get('MPESA_PASSKEY')}${ts}`).toString('base64');
  }

  async stkPush(phone: string, amountKes: number, reference: string, description: string): Promise<StkPushResult> {
    const ts = this.stamp();
    const res = await fetch(`${this.base}/mpesa/stkpush/v1/processrequest`, {
      method: 'POST', signal: AbortSignal.timeout(20_000),
      headers: { Authorization: `Bearer ${await this.accessToken()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        BusinessShortCode: this.get('MPESA_SHORTCODE'), Password: this.password(ts), Timestamp: ts, TransactionType: 'CustomerPayBillOnline',
        Amount: amountKes, PartyA: phone, PartyB: this.get('MPESA_SHORTCODE'), PhoneNumber: phone, CallBackURL: this.callbackUrl(),
        AccountReference: reference.slice(0, 12), TransactionDesc: description.slice(0, 13),
      }),
    }).catch(() => null);
    const j = (await res?.json().catch(() => null)) as any;
    if (!res?.ok || j?.ResponseCode !== '0') {
      this.log.warn(`STK push rejected: ${j?.errorMessage ?? j?.ResponseDescription ?? res?.status ?? 'network'}`);
      throw new BadGatewayException('Could not start M-Pesa payment. Please try again.');
    }
    return { merchantRequestId: j.MerchantRequestID, checkoutRequestId: j.CheckoutRequestID };
  }

  /** Returns null while the transaction is still being processed or on transport errors. */
  async stkQuery(checkoutRequestId: string): Promise<StkQueryResult | null> {
    const ts = this.stamp();
    const res = await fetch(`${this.base}/mpesa/stkpushquery/v1/query`, {
      method: 'POST', signal: AbortSignal.timeout(15_000),
      headers: { Authorization: `Bearer ${await this.accessToken()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ BusinessShortCode: this.get('MPESA_SHORTCODE'), Password: this.password(ts), Timestamp: ts, CheckoutRequestID: checkoutRequestId }),
    }).catch(() => null);
    if (!res?.ok) return null;
    const j = (await res.json().catch(() => null)) as any;
    if (j?.ResultCode === undefined) return null;
    return { resultCode: Number(j.ResultCode), resultDesc: String(j.ResultDesc ?? '') };
  }
}
