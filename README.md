# Payment Orchestrator

A focused **multi-PSP payment orchestration** service built as a portfolio piece for [Xsolla's Senior Software Engineer – Payments](https://jobs.lever.co/xsolla/ffaca67c-efa0-4a7d-a3bd-8a4e08d328a1) role.

Patterns are distilled from production work on **lambda-pay** — a serverless payment hub integrating 25+ PSPs (Adyen, PaymentIQ, PayModum/Worldpay, Trustly, Coinflow, and others) for a gaming platform.

## What this demonstrates

| Concern | Implementation |
|--------|----------------|
| **Gateway plugin model** | `Gateway` interface + registry — each PSP is a swappable adapter |
| **Payment routing** | Country + method → gateway (PIX→aggregator, EU bank→redirect, card→card PSP) |
| **Status finite state machine** | Illegal transitions rejected (adapted from production `is-valid-status-transition`) |
| **Webhook idempotency** | Claim-and-steal pattern for duplicate PSP notifications |
| **Race-safe callbacks** | Lookup by `merchantReference` (payment ID) before PSP `ref` is persisted |
| **Redirect / HPP flows** | Hosted payment page completion via callback |
| **Card + 3DS** | Sync auth, challenge redirect HTML, tokenization on success |
| **Aggregator API** | PaymentIQ-style `verifyuser` → `authorize` → `transfer` callback chain |

## Architecture

```
Client ──POST /payments──► PaymentOrchestrator
                              │
                    PaymentRouter (country, method)
                              │
              ┌───────────────┼───────────────┐
              ▼               ▼               ▼
        RedirectGateway   CardGateway   AggregatorGateway
              │               │               │
              └─────── PSP callbacks / redirects ───────┘
```

## Quick start

```bash
cd xsolla-proj
npm install
npm test
npm start
```

### Example requests

**EU bank transfer (redirect flow):**
```bash
curl -s -X POST http://localhost:3847/payments \
  -H 'Content-Type: application/json' \
  -d '{"userId":"u1","merchantId":"m1","amount":"50.00","currencyCode":"EUR","countryCode":"DE","method":"BANK_TRANSFER"}'
```

**Card payment (instant auth):**
```bash
curl -s -X POST http://localhost:3847/payments \
  -H 'Content-Type: application/json' \
  -d '{"userId":"u1","merchantId":"m1","amount":"10.00","currencyCode":"EUR","countryCode":"US","method":"CARD","cardPan":"4111111111111111"}'
```

**PIX via aggregator (verify → authorize → transfer):**
```bash
# 1. Create payment (country BR, method PIX)
# 2. POST /pay/callback/aggregator-psp {"action":"verifyuser","userId":"u1"}
# 3. POST /pay/callback/aggregator-psp {"action":"authorize","userId":"u1","merchantReference":"<paymentId>"}
# 4. POST /pay/callback/aggregator-psp {"action":"transfer","merchantReference":"<paymentId>","status":"SUCCESS"}
```

## Production lineage

This project intentionally mirrors patterns from a real payment microservice:

- **PayModum/Worldpay** → `RedirectGateway` (HPP redirect, webhook completion, saved-token path)
- **Adyen/Coinflow** → `CardGateway` (3DS challenge HTML, decline mapping, tokenization)
- **PaymentIQ** → `AggregatorGateway` (multi-provider routing, Integration API callbacks)

The full production service additionally uses event sourcing (Kinesis), DynamoDB idempotency, GraphQL APIs, wallet reconciliation, and gaming-specific compliance — omitted here to keep the scope readable.

## Author

Built by [Dusan] — Senior payments engineer with hands-on experience integrating card, APM, and aggregator PSPs in a regulated gaming environment.
