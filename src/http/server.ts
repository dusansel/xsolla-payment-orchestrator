import express from 'express';

import { PaymentGateway } from '../domain/types.js';
import { PaymentOrchestrator } from '../services/orchestrator.js';

function parseGatewayParam(provider: string): PaymentGateway {
  const normalized = provider.toUpperCase().replace(/-/g, '_');
  if (!Object.values(PaymentGateway).includes(normalized as PaymentGateway)) {
    throw new Error(`Unknown gateway: ${provider}`);
  }
  return normalized as PaymentGateway;
}

export function createApp(orchestrator: PaymentOrchestrator) {
  const app = express();
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.post('/payments', async (req, res) => {
    try {
      const result = await orchestrator.createPayment(req.body);
      res.status(201).json(result);
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Bad request' });
    }
  });

  app.get('/payments/:paymentId', (req, res) => {
    const payment = orchestrator.getPayment(req.params.paymentId);
    if (!payment) {
      res.status(404).json({ error: 'Payment not found' });
      return;
    }
    res.json({ payment });
  });

  app.post('/pay/callback/:provider', async (req, res) => {
    try {
      const gateway = parseGatewayParam(req.params.provider);
      const response = await orchestrator.handleCallback(gateway, {
        ...req.query,
        ...req.body,
      });
      res.status(200).send(typeof response === 'string' ? response : JSON.stringify(response));
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Callback failed' });
    }
  });

  app.get('/pay/redirect/:provider', async (req, res) => {
    try {
      const gateway = parseGatewayParam(req.params.provider);
      const location = await orchestrator.handleRedirect(gateway, req.query as Record<string, string>);
      res.redirect(302, location);
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Redirect failed' });
    }
  });

  app.get('/mock-hpp/:ref', (req, res) => {
    res.type('html').send(`<!DOCTYPE html><html><body>
      <h1>Mock Hosted Payment Page</h1>
      <p>Ref: ${req.params.ref}</p>
      <form method="POST" action="/pay/callback/redirect-psp">
        <input type="hidden" name="merchantReference" value="${req.query.paymentId ?? ''}" />
        <input type="hidden" name="transaction_id" value="${req.params.ref}" />
        <input type="hidden" name="event" value="AUTHORISED" />
        <input type="hidden" name="tokenId" value="tok_${req.params.ref}" />
        <input type="hidden" name="maskPan" value="****4242" />
        <button type="submit">Pay ${req.query.amount} ${req.query.currency}</button>
      </form>
    </body></html>`);
  });

  return app;
}
