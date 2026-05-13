import {
  PaymentGateway,
  PaymentMethod,
  PaymentProvider,
  PaymentType,
  RouteContext,
} from '../domain/types.js';
import { GatewayRegistry } from '../gateway/registry.js';

interface RouteRule {
  countries: string[];
  methods: PaymentMethod[];
  providers?: PaymentProvider[];
  currencies?: string[];
  gateway: PaymentGateway;
  priority: number;
}

const ROUTE_RULES: RouteRule[] = [
  {
    countries: ['BR'],
    methods: [PaymentMethod.PIX],
    gateway: PaymentGateway.AGGREGATOR_PSP,
    priority: 10,
  },
  {
    countries: ['DE', 'NL', 'SE', 'FI'],
    methods: [PaymentMethod.BANK_TRANSFER],
    gateway: PaymentGateway.REDIRECT_PSP,
    priority: 20,
  },
  {
    countries: ['*'],
    methods: [PaymentMethod.CARD],
    gateway: PaymentGateway.CARD_PSP,
    priority: 30,
  },
  {
    countries: ['*'],
    methods: [PaymentMethod.WALLET],
    providers: [PaymentProvider.SKRILL, PaymentProvider.NETELLER],
    gateway: PaymentGateway.AGGREGATOR_PSP,
    priority: 40,
  },
];

export class PaymentRouter {
  constructor(private readonly registry: GatewayRegistry) {}

  resolve(ctx: RouteContext): { gateway: PaymentGateway; provider: PaymentProvider } {
    const matches = ROUTE_RULES.filter(rule => {
      const countryOk = rule.countries.includes('*') || rule.countries.includes(ctx.countryCode);
      const methodOk = rule.methods.includes(ctx.method);
      const providerOk = !rule.providers || (ctx.provider && rule.providers.includes(ctx.provider));
      const currencyOk = !rule.currencies || rule.currencies.includes(ctx.currencyCode);
      return countryOk && methodOk && providerOk && currencyOk;
    }).sort((a, b) => a.priority - b.priority);

    const rule = matches[0];
    if (!rule) {
      throw new Error(`No route for ${ctx.countryCode}/${ctx.method}`);
    }

    const gateway = this.registry.get(rule.gateway);
    const provider = ctx.provider ?? defaultProvider(ctx.method, rule.gateway);

    if (!gateway.isPaymentOptionSupported({ method: ctx.method, provider, type: PaymentType.DEPOSIT })) {
      throw new Error(`Gateway ${rule.gateway} does not support ${provider}/${ctx.method}`);
    }

    return { gateway: rule.gateway, provider };
  }
}

function defaultProvider(method: PaymentMethod, gateway: PaymentGateway): PaymentProvider {
  if (gateway === PaymentGateway.REDIRECT_PSP) return PaymentProvider.TRUSTLY;
  if (gateway === PaymentGateway.CARD_PSP) return PaymentProvider.STRIPE;
  if (method === PaymentMethod.PIX) return PaymentProvider.WORLDPAY;
  return PaymentProvider.SKRILL;
}
