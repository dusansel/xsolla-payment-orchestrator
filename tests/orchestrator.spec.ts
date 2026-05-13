import { describe, expect, it } from 'vitest';

import { PaymentStore } from '../src/domain/payment-store.js';
import { AggregatorGateway } from '../src/gateway/aggregator-gateway.js';
import { CardGateway } from '../src/gateway/card-gateway.js';
import { RedirectGateway } from '../src/gateway/redirect-gateway.js';
import { GatewayRegistry } from '../src/gateway/registry.js';
import { IdempotencyService } from '../src/services/idempotency.js';
import { PaymentOrchestrator } from '../src/services/orchestrator.js';
import { PaymentRouter } from '../src/services/router.js';
import {
  PaymentGateway,
  PaymentMethod,
  PaymentProvider,
  PaymentStatus,
  PaymentType,
} from '../src/domain/types.js';

function createOrchestrator() {
  const store = new PaymentStore();
  const registry = new GatewayRegistry();
  registry.register(new RedirectGateway(store));
  registry.register(new CardGateway(store));
  registry.register(new AggregatorGateway(store));
  const router = new PaymentRouter(registry);
  const idempotency = new IdempotencyService();
  const orchestrator = new PaymentOrchestrator(
    store,
    registry,
    router,
    idempotency,
    'http://localhost:3847',
  );
  return { orchestrator, store };
}

describe('PaymentOrchestrator', () => {
  it('routes DE bank transfer to redirect PSP', async () => {
    const { orchestrator } = createOrchestrator();
    const result = await orchestrator.createPayment({
      userId: 'user-1',
      merchantId: 'merchant-1',
      amount: '50.00',
      currencyCode: 'EUR',
      countryCode: 'DE',
      method: PaymentMethod.BANK_TRANSFER,
    });

    expect(result.payment.gateway).toBe(PaymentGateway.REDIRECT_PSP);
    expect(result.payment.provider).toBe(PaymentProvider.TRUSTLY);
    expect(result.payment.status).toBe(PaymentStatus.PENDING_REDIRECT);
    expect(result.redirect?.uri).toContain('/mock-hpp/');
  });

  it('routes card payments and succeeds without 3DS for small amounts', async () => {
    const { orchestrator } = createOrchestrator();
    const result = await orchestrator.createPayment({
      userId: 'user-1',
      merchantId: 'merchant-1',
      amount: '10.00',
      currencyCode: 'EUR',
      countryCode: 'US',
      method: PaymentMethod.CARD,
      cardPan: '4111111111111111',
    });

    expect(result.payment.gateway).toBe(PaymentGateway.CARD_PSP);
    expect(result.payment.status).toBe(PaymentStatus.SUCCEEDED);
    expect(result.payment.accountToken).toMatch(/^tok_/);
  });

  it('requires 3DS for high-value card payments', async () => {
    const { orchestrator } = createOrchestrator();
    const result = await orchestrator.createPayment({
      userId: 'user-1',
      merchantId: 'merchant-1',
      amount: '150.00',
      currencyCode: 'EUR',
      countryCode: 'US',
      method: PaymentMethod.CARD,
      cardPan: '4111111111111111',
    });

    expect(result.payment.status).toBe(PaymentStatus.PENDING_3DS);
    expect(result.redirect?.html).toContain('<form');
  });

  it('deduplicates webhook callbacks via idempotency', async () => {
    const { orchestrator } = createOrchestrator();
    const created = await orchestrator.createPayment({
      userId: 'user-1',
      merchantId: 'merchant-1',
      amount: '50.00',
      currencyCode: 'EUR',
      countryCode: 'DE',
      method: PaymentMethod.BANK_TRANSFER,
    });

    const params = {
      merchantReference: created.payment.paymentId,
      transaction_id: created.payment.ref!,
      event: 'AUTHORISED',
      eventId: 'evt-1',
    };

    await orchestrator.handleCallback(PaymentGateway.REDIRECT_PSP, params);
    const second = await orchestrator.handleCallback(PaymentGateway.REDIRECT_PSP, params);

    expect(second).toBe('');
    expect(orchestrator.getPayment(created.payment.paymentId)?.status).toBe(PaymentStatus.SUCCEEDED);
  });
});

describe('AggregatorGateway flows', () => {
  it('runs verify → authorize → transfer chain', async () => {
    const { orchestrator } = createOrchestrator();
    const created = await orchestrator.createPayment({
      userId: 'user-br',
      merchantId: 'merchant-1',
      amount: '30.00',
      currencyCode: 'BRL',
      countryCode: 'BR',
      method: PaymentMethod.PIX,
    });

    const verify = await orchestrator.handleCallback(PaymentGateway.AGGREGATOR_PSP, {
      action: 'verifyuser',
      userId: 'user-br',
    });
    expect(verify).toMatchObject({ success: true, kycStatus: 'VERIFIED' });

    const authorize = await orchestrator.handleCallback(PaymentGateway.AGGREGATOR_PSP, {
      action: 'authorize',
      userId: 'user-br',
      merchantReference: created.payment.paymentId,
    });
    expect(authorize).toMatchObject({ success: true });

    const transfer = await orchestrator.handleCallback(PaymentGateway.AGGREGATOR_PSP, {
      action: 'transfer',
      merchantReference: created.payment.paymentId,
      status: 'SUCCESS',
    });
    expect(transfer).toMatchObject({ success: true });

    expect(orchestrator.getPayment(created.payment.paymentId)?.status).toBe(PaymentStatus.SUCCEEDED);
  });
});

describe('RedirectGateway race-safe lookup', () => {
  it('resolves payment by merchantReference before ref is indexed', async () => {
    const store = new PaymentStore();
    const gateway = new RedirectGateway(store);
    const payment = store.create({
      paymentId: 'pay-race',
      userId: 'u1',
      merchantId: 'm1',
      amount: '20',
      currencyCode: 'EUR',
      countryCode: 'DE',
      gateway: PaymentGateway.REDIRECT_PSP,
      provider: PaymentProvider.TRUSTLY,
      method: PaymentMethod.BANK_TRANSFER,
      type: PaymentType.DEPOSIT,
      status: PaymentStatus.PENDING_REDIRECT,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });

    await gateway.handleCallback({
      merchantReference: payment.paymentId,
      transaction_id: 'unknown-ref-not-yet-saved',
      event: 'AUTHORISED',
    });

    expect(store.findById('pay-race')?.status).toBe(PaymentStatus.SUCCEEDED);
  });
});
