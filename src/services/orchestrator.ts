import { randomUUID } from 'node:crypto';

import { buildPayment, PaymentStore } from '../domain/payment-store.js';
import { PaymentError } from '../domain/errors.js';
import {
  CreatePaymentRequest,
  CreatePaymentResult,
  PaymentGateway,
  PaymentStatus,
  PaymentStatusCode,
  PaymentType,
} from '../domain/types.js';
import { GatewayRegistry } from '../gateway/registry.js';
import { ClaimResult, IdempotencyService } from './idempotency.js';
import { PaymentRouter } from './router.js';

export class PaymentOrchestrator {
  constructor(
    private readonly store: PaymentStore,
    private readonly registry: GatewayRegistry,
    private readonly router: PaymentRouter,
    private readonly idempotency: IdempotencyService,
    private readonly callbackBaseUrl: string,
  ) {}

  async createPayment(request: CreatePaymentRequest): Promise<CreatePaymentResult> {
    const { gateway: gatewayName, provider } = this.router.resolve({
      countryCode: request.countryCode,
      method: request.method,
      provider: request.provider,
      currencyCode: request.currencyCode,
    });

    const payment = this.store.create(
      buildPayment({
        paymentId: randomUUID(),
        userId: request.userId,
        merchantId: request.merchantId,
        amount: request.amount,
        currencyCode: request.currencyCode,
        countryCode: request.countryCode,
        gateway: gatewayName,
        provider,
        method: request.method,
        type: request.type ?? PaymentType.DEPOSIT,
      }),
    );

    const gateway = this.registry.get(gatewayName);

    try {
      return await gateway.createPayment({
        payment,
        request,
        callbackBaseUrl: this.callbackBaseUrl,
      });
    } catch (error) {
      const statusCode =
        error instanceof PaymentError ? error.statusCode : PaymentStatusCode.SYSTEM_ERROR;
      const message = error instanceof Error ? error.message : 'Unknown error';

      return {
        payment: this.store.update(payment.paymentId, {
          status: PaymentStatus.FAILED,
          statusCode,
          errorMessage: message,
        }),
      };
    }
  }

  async handleCallback(
    gatewayName: PaymentGateway,
    params: Record<string, unknown>,
  ): Promise<string | Record<string, unknown>> {
    const idempotencyKey = buildCallbackIdempotencyKey(gatewayName, params);
    const claim = await this.idempotency.checkAndClaim(idempotencyKey);

    if (claim === ClaimResult.ALREADY_DONE) {
      return gatewayName === PaymentGateway.AGGREGATOR_PSP ? { success: true, duplicate: true } : '';
    }

    const gateway = this.registry.get(gatewayName);
    if (!gateway.handleCallback) {
      throw new Error(`Gateway ${gatewayName} does not support callbacks`);
    }

    try {
      const response = await gateway.handleCallback(params);
      await this.idempotency.markCompleted(idempotencyKey);
      return response;
    } catch (error) {
      throw error;
    }
  }

  async handleRedirect(gatewayName: PaymentGateway, params: Record<string, string>): Promise<string> {
    const gateway = this.registry.get(gatewayName);
    if (!gateway.handleRedirect) {
      throw new Error(`Gateway ${gatewayName} does not support redirects`);
    }
    return gateway.handleRedirect(params);
  }

  getPayment(paymentId: string) {
    return this.store.findById(paymentId);
  }
}

function buildCallbackIdempotencyKey(gateway: PaymentGateway, params: Record<string, unknown>): string {
  const paymentId = String(params.merchantReference ?? params.paymentId ?? '');
  const eventId = String(params.eventId ?? params.ref ?? params.action ?? params.event ?? 'default');
  return `callback:${gateway}:${paymentId}:${eventId}`;
}
