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

const DECLINED_PANS = new Set(['4000000000000002', '4000000000000069']);

function build3dsHtml(actionUrl: string, paymentId: string): string {
  return `<!DOCTYPE html><html><body onload="document.forms[0].submit()">
<form method="POST" action="${actionUrl}">
  <input type="hidden" name="paymentId" value="${paymentId}" />
  <input type="hidden" name="PaRes" value="mock-3ds-success" />
</form></body></html>`;
}

/**
 * Card PSP (Adyen / Coinflow pattern).
 * Sync auth with optional 3DS redirect; tokenizes card on success webhook.
 */
export class CardGateway implements Gateway {
  readonly name = PaymentGateway.CARD_PSP;

  constructor(private readonly store: PaymentStore) {}

  isPaymentOptionSupported(input: {
    method: PaymentMethod;
    provider: PaymentProvider;
    type: PaymentType;
  }): boolean {
    return (
      input.type === PaymentType.DEPOSIT &&
      input.method === PaymentMethod.CARD &&
      (input.provider === PaymentProvider.STRIPE || input.provider === PaymentProvider.WORLDPAY)
    );
  }

  async createPayment(ctx: GatewayCreateContext) {
    const { payment, request, callbackBaseUrl } = ctx;
    const ref = `card-${randomUUID().slice(0, 8)}`;

    if (request.savedToken) {
      const account = this.store.findAccountByToken(request.savedToken);
      if (!account) {
        throw new PaymentError(PaymentStatusCode.DECLINED, 'Saved card not found');
      }

      const updated = this.store.update(payment.paymentId, {
        ref,
        pspRef: `psp-${ref}`,
        status: PaymentStatus.PENDING,
      });

      await this.handleCallback({
        merchantReference: payment.paymentId,
        ref,
        resultCode: 'Authorised',
        token: request.savedToken,
        maskPan: account.label,
      });

      return { payment: this.store.findById(payment.paymentId)! };
    }

    const pan = (request.cardPan ?? '').replace(/\s/g, '');
    if (DECLINED_PANS.has(pan)) {
      const failed = this.store.update(payment.paymentId, {
        ref,
        status: PaymentStatus.FAILED,
        statusCode: PaymentStatusCode.INSUFFICIENT_FUNDS,
        errorMessage: 'Insufficient funds',
      });
      return { payment: failed };
    }

    const requires3ds = pan.endsWith('3220') || Number(payment.amount) >= 100;
    if (requires3ds) {
      const actionUrl = `${callbackBaseUrl}/pay/redirect/card-psp`;
      const updated = this.store.update(payment.paymentId, {
        ref,
        pspRef: `psp-${ref}`,
        status: PaymentStatus.PENDING_3DS,
      });

      return {
        payment: updated,
        redirect: {
          uri: actionUrl,
          iframeable: true,
          html: build3dsHtml(actionUrl, payment.paymentId),
        },
      };
    }

    const updated = this.store.update(payment.paymentId, {
      ref,
      pspRef: `psp-${ref}`,
      status: PaymentStatus.PENDING,
    });

    await this.handleCallback({
      merchantReference: payment.paymentId,
      ref,
      resultCode: 'Authorised',
      token: `tok_${ref}`,
      maskPan: pan ? `****${pan.slice(-4)}` : '****0000',
    });

    return { payment: this.store.findById(payment.paymentId)! };
  }

  async handleCallback(params: Record<string, unknown>): Promise<string> {
    const merchantReference = String(params.merchantReference ?? '');
    const ref = String(params.ref ?? '');

    const payment =
      (merchantReference ? this.store.findById(merchantReference) : undefined) ??
      (ref ? this.store.findByRef(ref) : undefined);

    if (!payment) {
      throw new PaymentError(PaymentStatusCode.SYSTEM_ERROR, 'PAYMENT_NOT_FOUND');
    }

    const resultCode = String(params.resultCode ?? 'Refused');
    const status =
      resultCode === 'Authorised' ? PaymentStatus.SUCCEEDED : PaymentStatus.FAILED;
    const statusCode =
      resultCode === 'Authorised'
        ? PaymentStatusCode.OK
        : resultCode === 'ChallengeShopper'
          ? PaymentStatusCode.FAILED_3D
          : PaymentStatusCode.DECLINED;

    if (payment.status === status) {
      return '';
    }

    const token = params.token ? String(params.token) : undefined;
    const maskPan = params.maskPan ? String(params.maskPan) : undefined;

    if (status === PaymentStatus.SUCCEEDED && token) {
      this.store.upsertAccount({
        accountId: randomUUID(),
        userId: payment.userId,
        gateway: payment.gateway,
        provider: payment.provider,
        label: maskPan ?? token,
        token,
        createdAt: Date.now(),
      });
    }

    this.store.update(payment.paymentId, {
      status,
      statusCode,
      accountToken: token,
      errorMessage: status === PaymentStatus.FAILED ? String(params.refusalReason ?? 'Declined') : undefined,
    });

    return '';
  }

  async handleRedirect(params: Record<string, string>): Promise<string> {
    const payment = this.store.findById(params.paymentId);
    if (!payment?.ref) {
      throw new PaymentError(PaymentStatusCode.SYSTEM_ERROR, 'PAYMENT_NOT_FOUND');
    }

    await this.handleCallback({
      merchantReference: payment.paymentId,
      ref: payment.ref,
      resultCode: 'Authorised',
      token: `tok_${payment.ref}`,
      maskPan: '****3220',
    });

    return params.returnUrl ?? `https://merchant.example/checkout/result?paymentId=${payment.paymentId}`;
  }
}
