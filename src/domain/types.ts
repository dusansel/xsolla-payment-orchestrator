/** Supported payment gateway integrations (mock PSPs). */
export enum PaymentGateway {
  REDIRECT_PSP = 'REDIRECT_PSP',
  CARD_PSP = 'CARD_PSP',
  AGGREGATOR_PSP = 'AGGREGATOR_PSP',
}

/** Payment method categories. */
export enum PaymentMethod {
  CARD = 'CARD',
  BANK_TRANSFER = 'BANK_TRANSFER',
  WALLET = 'WALLET',
  PIX = 'PIX',
}

/** PSP brand shown to the payer. */
export enum PaymentProvider {
  WORLDPAY = 'WORLDPAY',
  STRIPE = 'STRIPE',
  TRUSTLY = 'TRUSTLY',
  SKRILL = 'SKRILL',
  NETELLER = 'NETELLER',
}

export enum PaymentType {
  DEPOSIT = 'DEPOSIT',
  WITHDRAWAL = 'WITHDRAWAL',
}

/** Lifecycle status of a payment attempt. */
export enum PaymentStatus {
  STARTED = 'STARTED',
  PENDING = 'PENDING',
  PENDING_REDIRECT = 'PENDING_REDIRECT',
  PENDING_3DS = 'PENDING_3DS',
  SUCCEEDED = 'SUCCEEDED',
  FAILED = 'FAILED',
  ABANDONED = 'ABANDONED',
}

/** Granular failure / outcome codes mapped from PSP responses. */
export enum PaymentStatusCode {
  OK = 'OK',
  SYSTEM_ERROR = 'SYSTEM_ERROR',
  INSUFFICIENT_FUNDS = 'INSUFFICIENT_FUNDS',
  FAILED_3D = 'FAILED_3D',
  DECLINED = 'DECLINED',
  USER_CANCELLED = 'USER_CANCELLED',
}

export interface Payment {
  paymentId: string;
  userId: string;
  merchantId: string;
  amount: string;
  currencyCode: string;
  countryCode: string;
  gateway: PaymentGateway;
  provider: PaymentProvider;
  method: PaymentMethod;
  type: PaymentType;
  status: PaymentStatus;
  statusCode?: PaymentStatusCode;
  errorMessage?: string;
  /** Internal PSP transaction reference. */
  ref?: string;
  /** PSP-side reference (e.g. acquirer ref). */
  pspRef?: string;
  /** Saved instrument token after successful card payment. */
  accountToken?: string;
  createdAt: number;
  updatedAt: number;
}

export interface CreatePaymentRequest {
  userId: string;
  merchantId: string;
  amount: string;
  currencyCode: string;
  countryCode: string;
  method: PaymentMethod;
  provider?: PaymentProvider;
  type?: PaymentType;
  /** Use a previously tokenized card. */
  savedToken?: string;
  /** Card PAN for new card payments (mock — never log in production). */
  cardPan?: string;
}

export interface PaymentRedirect {
  uri: string;
  iframeable: boolean;
  /** HTML auto-submit form for 3DS challenges. */
  html?: string;
}

export interface CreatePaymentResult {
  payment: Payment;
  redirect?: PaymentRedirect;
}

export interface PaymentAccount {
  accountId: string;
  userId: string;
  gateway: PaymentGateway;
  provider: PaymentProvider;
  label: string;
  token?: string;
  createdAt: number;
}

export interface RouteContext {
  countryCode: string;
  method: PaymentMethod;
  provider?: PaymentProvider;
  currencyCode: string;
}
