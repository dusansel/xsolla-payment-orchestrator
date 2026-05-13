import { randomUUID } from 'node:crypto';

import { PaymentStore } from '../domain/payment-store.js';
import { PaymentError } from '../domain/errors.js';
import {
  PaymentGateway,
  PaymentMethod,
  PaymentProvider,
  PaymentStatus,
  PaymentStatusCode,
  PaymentType,
} from '../domain/types.js';
import { Gateway, GatewayCreateContext } from './gateway.js';

/**
 * Redirect-based PSP (Trustly / PayModum pattern).
 * Creates a hosted payment page; completion arrives via webhook.
 * Supports saved-token silent charges without redirect.
 */
export class RedirectGateway implements Gateway {
  readonly name = PaymentGateway.REDIRECT_PSP;

  constructor(private readonly store: PaymentStore) {}

  isPaymentOptionSupported(input: {
    method: PaymentMethod;
    provider: PaymentProvider;
    type: PaymentType;
  }): boolean {
    return (
      input.type === PaymentType.DEPOSIT &&
      input.provider === PaymentProvider.TRUSTLY &&
      (input.method === PaymentMethod.BANK_TRANSFER || input.method === PaymentMethod.WALLET)
    );
  }

  async createPayment(ctx: GatewayCreateContext) {
    const { payment, request, callbackBaseUrl } = ctx;
    const ref = `rdr-${randomUUID().slice(0, 8)}`;

    if (request.savedToken) {
      const account = this.store.findAccountByToken(request.savedToken);
      if (!account) {
        throw new PaymentError(PaymentStatusCode.DECLINED, 'Saved instrument not found');
      }

      const updated = this.store.update(payment.paymentId, {
        ref,
        pspRef: `psp-${ref}`,
        status: PaymentStatus.PENDING,
      });

      return { payment: updated };
    }

    const paymentUrl = `${callbackBaseUrl}/mock-hpp/${ref}?amount=${payment.amount}&currency=${payment.currencyCode}`;
    const updated = this.store.update(payment.paymentId, {
      ref,
      pspRef: `psp-${ref}`,
      status: PaymentStatus.PENDING_REDIRECT,
    });

    return {
      payment: updated,
      redirect: { uri: paymentUrl, iframeable: false },
    };
  }

  async handleCallback(params: Record<string, unknown>): Promise<string> {
    const merchantReference = String(params.merchantReference ?? '');
    const transactionId = String(params.transaction_id ?? params.ref ?? '');

    let payment =
      (merchantReference ? this.store.findById(merchantReference) : undefined) ??
      (transactionId ? this.store.findByRef(transactionId) : undefined);

    if (!payment) {
      throw new PaymentError(PaymentStatusCode.SYSTEM_ERROR, 'PAYMENT_NOT_FOUND');
    }

    const event = String(params.event ?? 'AUTHORISED');
    const status = event === 'AUTHORISED' ? PaymentStatus.SUCCEEDED : PaymentStatus.FAILED;

    if (payment.status === status) {
      return '';
    }

    const tokenId = params.tokenId ? String(params.tokenId) : undefined;
    const maskPan = params.maskPan ? String(params.maskPan) : undefined;

    if (status === PaymentStatus.SUCCEEDED && (tokenId || maskPan)) {
      const account = this.store.upsertAccount({
        accountId: randomUUID(),
        userId: payment.userId,
        gateway: payment.gateway,
        provider: payment.provider,
        label: maskPan ?? tokenId!,
        token: tokenId,
        createdAt: Date.now(),
      });
      payment = this.store.update(payment.paymentId, {
        status,
        accountToken: account.token,
        statusCode: PaymentStatusCode.OK,
      });
      return '';
    }

    this.store.update(payment.paymentId, {
      status,
      statusCode: status === PaymentStatus.SUCCEEDED ? PaymentStatusCode.OK : PaymentStatusCode.DECLINED,
      errorMessage: status === PaymentStatus.FAILED ? String(params.message ?? 'Declined') : undefined,
    });

    return '';
  }

  async handleRedirect(params: Record<string, string>): Promise<string> {
    const paymentId = params.paymentId;
    const payment = this.store.findById(paymentId);
    if (!payment?.ref) {
      throw new PaymentError(PaymentStatusCode.SYSTEM_ERROR, 'PAYMENT_NOT_FOUND');
    }

    await this.handleCallback({
      merchantReference: paymentId,
      transaction_id: payment.ref,
      event: params.result === 'cancel' ? 'CANCELLED' : 'AUTHORISED',
      tokenId: params.saveCard === 'true' ? `tok_${payment.ref}` : undefined,
      maskPan: '****4242',
    });

    return params.returnUrl ?? `https://merchant.example/checkout/result?paymentId=${paymentId}`;
  }
}
