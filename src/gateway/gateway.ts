import { CreatePaymentRequest, CreatePaymentResult, Payment, PaymentGateway, PaymentMethod, PaymentProvider, PaymentType } from '../domain/types.js';

export interface GatewayCreateContext {
  payment: Payment;
  request: CreatePaymentRequest;
  callbackBaseUrl: string;
}

export interface Gateway {
  readonly name: PaymentGateway;

  isPaymentOptionSupported(input: {
    method: PaymentMethod;
    provider: PaymentProvider;
    type: PaymentType;
  }): boolean;

  createPayment(ctx: GatewayCreateContext): Promise<CreatePaymentResult>;

  handleCallback?(params: Record<string, unknown>): Promise<string | Record<string, unknown>>;

  handleRedirect?(params: Record<string, string>): Promise<string>;
}
