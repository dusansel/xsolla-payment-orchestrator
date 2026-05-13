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

/** Routes internal (provider, method) pairs to aggregator sub-services. */
const AGGREGATOR_ROUTE_MAP: Record<string, { provider: string; service: string }> = {
  [`${PaymentProvider.SKRILL}:${PaymentMethod.WALLET}`]: { provider: 'skrill', service: 'wallet' },
  [`${PaymentProvider.NETELLER}:${PaymentMethod.WALLET}`]: { provider: 'neteller', service: 'wallet' },
  [`${PaymentProvider.WORLDPAY}:${PaymentMethod.PIX}`]: { provider: 'pix', service: 'instant' },
};

type AggregatorAction = 'verifyuser' | 'authorize' | 'transfer' | 'cancel';

/**
 * Aggregator PSP (PaymentIQ / Xsolla Pay Station pattern).
 * Single integration exposing verify → authorize → capture callback chain.
 */
export class AggregatorGateway implements Gateway {
  readonly name = PaymentGateway.AGGREGATOR_PSP;

  constructor(private readonly store: PaymentStore) {}

  isPaymentOptionSupported(input: {
    method: PaymentMethod;
    provider: PaymentProvider;
    type: PaymentType;
  }): boolean {
    return (
      input.type === PaymentType.DEPOSIT &&
      AGGREGATOR_ROUTE_MAP[`${input.provider}:${input.method}`] !== undefined
    );
  }

  async createPayment(ctx: GatewayCreateContext) {
    const { payment, request } = ctx;
    const route = AGGREGATOR_ROUTE_MAP[`${payment.provider}:${payment.method}`];
    if (!route) {
      throw new PaymentError(PaymentStatusCode.SYSTEM_ERROR, 'Route not configured');
    }

    const ref = `agg-${randomUUID().slice(0, 8)}`;
    const updated = this.store.update(payment.paymentId, {
      ref,
      pspRef: `${route.provider}-${ref}`,
      status: PaymentStatus.PENDING,
    });

    return { payment: updated };
  }

  async handleCallback(params: Record<string, unknown>): Promise<Record<string, unknown>> {
    const action = String(params.action ?? params.proxy ?? '') as AggregatorAction;
    const userId = String(params.userId ?? '');
    const paymentId = String(params.merchantReference ?? params.paymentId ?? '');

    switch (action) {
      case 'verifyuser':
        return {
          success: true,
          userId,
          balance: '1000.00',
          kycStatus: 'VERIFIED',
        };

      case 'authorize': {
        const payment = this.store.findById(paymentId);
        if (!payment) {
          return { success: false, errCode: 'PAYMENT_NOT_FOUND' };
        }
        if (payment.userId !== userId) {
          return { success: false, errCode: 'USER_MISMATCH' };
        }
        return {
          success: true,
          authCode: `auth-${payment.ref}`,
          merchantTxId: payment.paymentId,
        };
      }

      case 'transfer': {
        const payment =
          this.store.findById(paymentId) ??
          (params.ref ? this.store.findByRef(String(params.ref)) : undefined);

        if (!payment) {
          return { success: false, errCode: 'PAYMENT_NOT_FOUND' };
        }

        if (payment.status === PaymentStatus.SUCCEEDED) {
          return { success: true, txId: payment.ref };
        }

        const outcome = String(params.status ?? 'SUCCESS');
        const status = outcome === 'SUCCESS' ? PaymentStatus.SUCCEEDED : PaymentStatus.FAILED;

        this.store.update(payment.paymentId, {
          status,
          statusCode: status === PaymentStatus.SUCCEEDED ? PaymentStatusCode.OK : PaymentStatusCode.DECLINED,
        });

        return { success: status === PaymentStatus.SUCCEEDED, txId: payment.ref };
      }

      case 'cancel': {
        const payment = this.store.findById(paymentId);
        if (!payment) {
          return { success: false, errCode: 'PAYMENT_NOT_FOUND' };
        }
        this.store.update(payment.paymentId, {
          status: PaymentStatus.FAILED,
          statusCode: PaymentStatusCode.USER_CANCELLED,
        });
        return { success: true };
      }

      default:
        throw new PaymentError(PaymentStatusCode.SYSTEM_ERROR, `Unknown aggregator action: ${action}`);
    }
  }
}
