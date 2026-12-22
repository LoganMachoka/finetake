
import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';

export interface StkPushResult {
  merchantRequestId: string;
  checkoutRequestId: string;
}

export interface StkQueryResult {
  resultCode: number;
  resultDesc: string;
}

export interface B2cPaymentResult {
  conversationId: string;
  originatorConversationId: string;
  responseCode: string;
  responseDescription: string;
}

interface DarajaB2cResponse {
  ConversationID?: unknown;
  OriginatorConversationID?: unknown;
  ResponseCode?: unknown;
  ResponseDescription?: unknown;
  errorCode?: unknown;
  errorMessage?: unknown;
}

interface DarajaTokenResponse {
  access_token?: unknown;
  expires_in?: unknown;
  error?: unknown;
  error_description?: unknown;
}

interface DarajaStkResponse {
  MerchantRequestID?: unknown;
  CheckoutRequestID?: unknown;
  ResponseCode?: unknown;
  ResponseDescription?: unknown;
  CustomerMessage?: unknown;
  errorCode?: unknown;
  errorMessage?: unknown;
}

interface DarajaQueryResponse {
  ResultCode?: unknown;
  ResultDesc?: unknown;
  errorCode?: unknown;
  errorMessage?: unknown;
}

@Injectable()
export class MpesaService {
  private readonly logger = new Logger(MpesaService.name);

  private cachedToken: string | null = null;
  private tokenExpiresAt = 0;
  private tokenPromise: Promise<string> | null = null;

  private readonly requestTimeoutMs = 15_000;
  private readonly tokenRefreshBufferMs = 60_000;

  constructor(
    private readonly config: ConfigService<Env, true>,
  ) {}

  private get(key: keyof Env): string {
    return this.config.get(key, { infer: true }) as string;
  }

  private get baseUrl(): string {
    const environment = this.get('MPESA_ENV');

    if (environment === 'production') {
      return 'https://api.safaricom.co.ke';
    }

    return 'https://sandbox.safaricom.co.ke';
  }

  static normalisePhone(raw: string): string {
    if (typeof raw !== 'string') {
      throw new BadRequestException('A valid Safaricom phone number is required');
    }

    const phone = raw.replace(/[\s()+-]/g, '');

    let normalized: string;

    if (/^0[17]\d{8}$/.test(phone)) {
      normalized = `254${phone.slice(1)}`;
    } else if (/^254[17]\d{8}$/.test(phone)) {
      normalized = phone;
    } else {
      throw new BadRequestException('Invalid Safaricom phone number');
    }

    return normalized;
  }

  callbackUrl(): string {
    const base = this.get('MPESA_CALLBACK_BASE_URL').replace(/\/+$/, '');
    const secret = this.get('MPESA_CALLBACK_SECRET');

    if (!base || !secret) {
      throw new ServiceUnavailableException(
        'M-Pesa callback configuration is incomplete',
      );
    }

    return `${base}/api/v1/payments/mpesa/callback/${encodeURIComponent(secret)}`;
  }

  private stamp(): string {
    // Daraja timestamps use Kenya local time (UTC+3).
    const date = new Date(Date.now() + 3 * 60 * 60 * 1000);

    const year = date.getUTCFullYear();
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    const day = String(date.getUTCDate()).padStart(2, '0');
    const hour = String(date.getUTCHours()).padStart(2, '0');
    const minute = String(date.getUTCMinutes()).padStart(2, '0');
    const second = String(date.getUTCSeconds()).padStart(2, '0');

    return `${year}${month}${day}${hour}${minute}${second}`;
  }

  private password(timestamp: string): string {
    const shortcode = this.get('MPESA_SHORTCODE');
    const passkey = this.get('MPESA_PASSKEY');

    if (!shortcode || !passkey) {
      throw new ServiceUnavailableException(
        'M-Pesa STK Push configuration is incomplete',
      );
    }

    return Buffer.from(`${shortcode}${passkey}${timestamp}`).toString('base64');
  }

  private async accessToken(): Promise<string> {
    if (
      this.cachedToken &&
      Date.now() < this.tokenExpiresAt - this.tokenRefreshBufferMs
    ) {
      return this.cachedToken;
    }

    // Coalesce concurrent refreshes within this application instance.
    if (this.tokenPromise) {
      return this.tokenPromise;
    }

    this.tokenPromise = this.fetchAccessToken();

    try {
      return await this.tokenPromise;
    } finally {
      this.tokenPromise = null;
    }
  }

  private async fetchAccessToken(): Promise<string> {
    const consumerKey = this.get('MPESA_CONSUMER_KEY');
    const consumerSecret = this.get('MPESA_CONSUMER_SECRET');

    if (!consumerKey || !consumerSecret) {
      throw new ServiceUnavailableException(
        'M-Pesa API credentials are not configured',
      );
    }

    const credentials = Buffer.from(
      `${consumerKey}:${consumerSecret}`,
    ).toString('base64');

    let response: Response;

    try {
      response = await fetch(
        `${this.baseUrl}/oauth/v1/generate?grant_type=client_credentials`,
        {
          method: 'GET',
          headers: {
            Authorization: `Basic ${credentials}`,
            Accept: 'application/json',
          },
          signal: AbortSignal.timeout(this.requestTimeoutMs),
        },
      );
    } catch (error: unknown) {
      this.logger.warn(
        `M-Pesa token request failed: ${this.errorMessage(error)}`,
      );

      throw new BadGatewayException(
        'Could not connect to the M-Pesa service',
      );
    }

    let payload: DarajaTokenResponse;

    try {
      payload = (await response.json()) as DarajaTokenResponse;
    } catch {
      this.logger.warn(
        `M-Pesa token endpoint returned invalid JSON (HTTP ${response.status})`,
      );

      throw new BadGatewayException(
        'Invalid response from the M-Pesa service',
      );
    }

    if (!response.ok) {
      this.logger.warn(
        `M-Pesa token endpoint returned HTTP ${response.status}`,
      );

      throw new BadGatewayException(
        'M-Pesa authentication failed',
      );
    }

    const token = payload.access_token;
    const expiresIn = Number(payload.expires_in);

    if (
      typeof token !== 'string' ||
      token.length === 0 ||
      !Number.isFinite(expiresIn) ||
      expiresIn <= 0
    ) {
      this.logger.warn('M-Pesa token response was incomplete');

      throw new BadGatewayException(
        'Invalid authentication response from the M-Pesa service',
      );
    }

    this.cachedToken = token;
    this.tokenExpiresAt = Date.now() + expiresIn * 1000;

    return token;
  }

  async stkPush(
    phone: string,
    amountKes: number,
    reference: string,
    description: string,
  ): Promise<StkPushResult> {
    const normalizedPhone = MpesaService.normalisePhone(phone);

    if (!Number.isSafeInteger(amountKes) || amountKes < 1) {
      throw new BadRequestException(
        'Payment amount must be a positive whole number of Kenyan shillings',
      );
    }

    const accountReference = reference.trim();
    const transactionDescription = description.trim();

    if (
      !accountReference ||
      accountReference.length > 12 ||
      !/^[a-zA-Z0-9._-]+$/.test(accountReference)
    ) {
      throw new BadRequestException(
        'Payment reference must be 1–12 alphanumeric characters, dots, underscores or hyphens',
      );
    }

    if (
      !transactionDescription ||
      transactionDescription.length > 13
    ) {
      throw new BadRequestException(
        'Payment description must contain 1–13 characters',
      );
    }

    const shortcode = this.get('MPESA_SHORTCODE');
    const timestamp = this.stamp();
    const password = this.password(timestamp);
    const token = await this.accessToken();

    const callbackUrl = this.callbackUrl();
const requestBody = JSON.stringify({
  BusinessShortCode: shortcode,
  Password: password,
  Timestamp: timestamp,
  TransactionType: 'CustomerPayBillOnline',
  Amount: amountKes,
  PartyA: normalizedPhone,
  PartyB: shortcode,
  PhoneNumber: normalizedPhone,
  CallBackURL: callbackUrl,
  AccountReference: accountReference,
  TransactionDesc: transactionDescription,
});

    let response: Response;

    try {
      response = await fetch(
        `${this.baseUrl}/mpesa/stkpush/v1/processrequest`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: requestBody,
          signal: AbortSignal.timeout(this.requestTimeoutMs),
        },
      );
    } catch (error: unknown) {
      this.logger.warn(
        `M-Pesa STK request failed: ${this.errorMessage(error)}`,
      );

      // The request may have reached Safaricom before the connection failed.
      // The caller must not blindly create a second payment attempt.
      throw new BadGatewayException({
        message: 'Unable to confirm the M-Pesa request response',
        code: 'MPESA_REQUEST_OUTCOME_UNKNOWN',
      });
    }

    let payload: DarajaStkResponse;

    try {
      payload = (await response.json()) as DarajaStkResponse;
    } catch {
      this.logger.warn(
        `M-Pesa STK endpoint returned invalid JSON (HTTP ${response.status})`,
      );

      throw new BadGatewayException({
        message: 'Invalid response from the M-Pesa service',
        code: 'MPESA_INVALID_RESPONSE',
      });
    }

    if (
      !response.ok ||
      String(payload.ResponseCode ?? '') !== '0'
    ) {
      const str = (v: unknown) => (typeof v === 'string' ? v : 'n/a');

      this.logger.error(
        `M-Pesa STK rejected: http=${response.status} ` +
          `errorCode=${str(payload.errorCode)} ` +
          `errorMessage="${str(payload.errorMessage)}" ` +
          `responseCode=${String(payload.ResponseCode ?? 'missing')} ` +
          `partyB=${shortcode} callbackHost=${new URL(callbackUrl).host} ` +
          `amount=${amountKes} env=${this.get('MPESA_ENV')}`,
      );

      throw new BadGatewayException({
        message: 'M-Pesa did not accept the payment request',
        code: 'MPESA_STK_REJECTED',
      });
    }

    if (
      typeof payload.MerchantRequestID !== 'string' ||
      payload.MerchantRequestID.length === 0 ||
      typeof payload.CheckoutRequestID !== 'string' ||
      payload.CheckoutRequestID.length === 0
    ) {
      this.logger.warn('M-Pesa STK response is missing request identifiers');

      throw new BadGatewayException({
        message: 'M-Pesa returned an incomplete payment response',
        code: 'MPESA_INCOMPLETE_RESPONSE',
      });
    }

    return {
      merchantRequestId: payload.MerchantRequestID,
      checkoutRequestId: payload.CheckoutRequestID,
    };
  }

  async stkQuery(
    checkoutRequestId: string,
  ): Promise<StkQueryResult | null> {
    if (
      typeof checkoutRequestId !== 'string' ||
      checkoutRequestId.trim().length === 0
    ) {
      throw new BadRequestException('Checkout request ID is required');
    }

    const shortcode = this.get('MPESA_SHORTCODE');
    const timestamp = this.stamp();
    const password = this.password(timestamp);
    const token = await this.accessToken();

    let response: Response;

    try {
      response = await fetch(
        `${this.baseUrl}/mpesa/stkpushquery/v1/query`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            BusinessShortCode: shortcode,
            Password: password,
            Timestamp: timestamp,
            CheckoutRequestID: checkoutRequestId.trim(),
          }),
          signal: AbortSignal.timeout(this.requestTimeoutMs),
        },
      );
    } catch (error: unknown) {
      this.logger.warn(
        `M-Pesa STK query failed: ${this.errorMessage(error)}`,
      );

      return null;
    }

    let payload: DarajaQueryResponse;

    try {
      payload = (await response.json()) as DarajaQueryResponse;
    } catch {
      this.logger.warn(
        `M-Pesa STK query returned invalid JSON (HTTP ${response.status})`,
      );

      return null;
    }

    if (!response.ok) {
      this.logger.warn(
        `M-Pesa STK query returned HTTP ${response.status}`,
      );

      return null;
    }

    const resultCode = Number(payload.ResultCode);

    if (
      payload.ResultCode === undefined ||
      payload.ResultCode === null ||
      !Number.isFinite(resultCode)
    ) {
      // Some query responses contain a descriptive error rather than a
      // final transaction result. Do not treat those as payment success.
      return null;
    }

    return {
      resultCode,
      resultDesc:
        typeof payload.ResultDesc === 'string'
          ? payload.ResultDesc
          : 'M-Pesa query completed',
    };
  }

  async b2cPayment(
    phone: string,
    amountKes: number,
    remarks: string,
    occasion: string,
    resultUrl: string,
    timeoutUrl: string,
  ): Promise<B2cPaymentResult> {
    // Never allow B2C transfers unless explicitly enabled.
    if (!this.config.get('MPESA_B2C_ENABLED', { infer: true })) {
      throw new ServiceUnavailableException(
        'M-Pesa B2C payouts are currently disabled',
      );
    }

    const initiatorName = this.get('MPESA_B2C_INITIATOR_NAME');
    const securityCredential = this.get('MPESA_B2C_SECURITY_CREDENTIAL');
    const shortcode = this.get('MPESA_B2C_SHORTCODE');
    const commandId = this.get('MPESA_B2C_COMMAND_ID');

    if (
      !initiatorName ||
      !securityCredential ||
      !shortcode ||
      !commandId
    ) {
      throw new ServiceUnavailableException(
        'M-Pesa B2C configuration is incomplete',
      );
    }

    const normalizedPhone = MpesaService.normalisePhone(phone);

    if (!Number.isSafeInteger(amountKes) || amountKes < 1) {
      throw new BadRequestException(
        'Payout amount must be a positive whole number of Kenyan shillings',
      );
    }

    const cleanRemarks = remarks.trim();
    const cleanOccasion = occasion.trim();

    if (
      !cleanRemarks ||
      cleanRemarks.length > 100 ||
      !cleanOccasion ||
      cleanOccasion.length > 100
    ) {
      throw new BadRequestException(
        'B2C remarks and occasion must contain 1–100 characters',
      );
    }

    // Require absolute HTTPS callback URLs.
    for (const callback of [resultUrl, timeoutUrl]) {
      let parsed: URL;

      try {
        parsed = new URL(callback);
      } catch {
        throw new BadRequestException(
          'Invalid B2C callback URL configuration',
        );
      }

      if (parsed.protocol !== 'https:') {
        throw new BadRequestException(
          'B2C callback URLs must use HTTPS',
        );
      }
    }

    const token = await this.accessToken();

    const requestBody = {
      InitiatorName: initiatorName,
      SecurityCredential: securityCredential,
      CommandID: commandId,
      Amount: amountKes,
      PartyA: shortcode,
      PartyB: normalizedPhone,
      Remarks: cleanRemarks,
      QueueTimeOutURL: timeoutUrl,
      ResultURL: resultUrl,
      Occasion: cleanOccasion,
    };

    let response: Response;

    try {
      response = await fetch(
        `${this.baseUrl}/mpesa/b2c/v1/paymentrequest`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(requestBody),
          signal: AbortSignal.timeout(this.requestTimeoutMs),
        },
      );
    } catch (error: unknown) {
      this.logger.warn(
        `M-Pesa B2C request failed: ${this.errorMessage(error)}`,
      );

      // Safaricom may have received the request.
      // Never automatically submit another transfer after an ambiguous timeout.
      throw new BadGatewayException({
        message: 'Unable to confirm the M-Pesa B2C request response',
        code: 'MPESA_B2C_OUTCOME_UNKNOWN',
      });
    }

    let payload: DarajaB2cResponse;

    try {
      payload = (await response.json()) as DarajaB2cResponse;
    } catch {
      this.logger.warn(
        `M-Pesa B2C endpoint returned invalid JSON (HTTP ${response.status})`,
      );

      throw new BadGatewayException({
        message: 'Invalid response from the M-Pesa B2C service',
        code: 'MPESA_B2C_INVALID_RESPONSE',
      });
    }

    if (
      !response.ok ||
      String(payload.ResponseCode ?? '') !== '0'
    ) {
      this.logger.error(
        `M-Pesa B2C rejected: HTTP ${response.status}, ` +
          `responseCode=${String(payload.ResponseCode ?? 'missing')}, ` +
          `errorCode=${String(payload.errorCode ?? 'n/a')}`,
      );

      throw new BadGatewayException({
        message: 'M-Pesa did not accept the B2C payout request',
        code: 'MPESA_B2C_REJECTED',
      });
    }

    if (
      typeof payload.ConversationID !== 'string' ||
      !payload.ConversationID ||
      typeof payload.OriginatorConversationID !== 'string' ||
      !payload.OriginatorConversationID
    ) {
      throw new BadGatewayException({
        message: 'M-Pesa returned an incomplete B2C response',
        code: 'MPESA_B2C_INCOMPLETE_RESPONSE',
      });
    }

    return {
      conversationId: payload.ConversationID,
      originatorConversationId: payload.OriginatorConversationID,
      responseCode: String(payload.ResponseCode),
      responseDescription:
        typeof payload.ResponseDescription === 'string'
          ? payload.ResponseDescription
          : 'B2C request accepted',
    };
  }

  private errorMessage(error: unknown): string {
    if (error instanceof Error) {
      return error.name === 'TimeoutError'
        ? 'request timed out'
        : error.message;
    }

    return 'unknown network error';
  }
}
