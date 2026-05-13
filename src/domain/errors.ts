import { PaymentStatusCode } from './types.js';

export class PaymentError extends Error {
  constructor(
    readonly statusCode: PaymentStatusCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'PaymentError';
  }
}

export class InvalidStatusTransitionError extends Error {
  constructor(
    readonly from: string,
    readonly to: string,
  ) {
    super(`Invalid payment status transition: ${from} → ${to}`);
    this.name = 'InvalidStatusTransitionError';
  }
}

export class PaymentNotFoundError extends Error {
  constructor(readonly lookup: string) {
    super(`Payment not found: ${lookup}`);
    this.name = 'PaymentNotFoundError';
  }
}
