import { PaymentStore } from './domain/payment-store.js';
import { AggregatorGateway } from './gateway/aggregator-gateway.js';
import { CardGateway } from './gateway/card-gateway.js';
import { RedirectGateway } from './gateway/redirect-gateway.js';
import { GatewayRegistry } from './gateway/registry.js';
import { createApp } from './http/server.js';
import { IdempotencyService } from './services/idempotency.js';
import { PaymentOrchestrator } from './services/orchestrator.js';
import { PaymentRouter } from './services/router.js';

export function bootstrap(port = 3847) {
  const store = new PaymentStore();
  const registry = new GatewayRegistry();
  registry.register(new RedirectGateway(store));
  registry.register(new CardGateway(store));
  registry.register(new AggregatorGateway(store));

  const router = new PaymentRouter(registry);
  const idempotency = new IdempotencyService();
  const callbackBaseUrl = `http://localhost:${port}`;

  const orchestrator = new PaymentOrchestrator(store, registry, router, idempotency, callbackBaseUrl);
  const app = createApp(orchestrator);

  app.listen(port, () => {
    console.log(`Payment orchestrator listening on http://localhost:${port}`);
    console.log('Try: POST /payments with {"userId":"u1","merchantId":"m1","amount":"25.00","currencyCode":"EUR","countryCode":"DE","method":"BANK_TRANSFER"}');
  });

  return { app, orchestrator, store };
}

bootstrap();
