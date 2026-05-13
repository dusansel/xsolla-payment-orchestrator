import { PaymentGateway } from '../domain/types.js';
import { Gateway } from './gateway.js';

export class GatewayRegistry {
  private readonly gateways = new Map<PaymentGateway, Gateway>();

  register(gateway: Gateway): void {
    this.gateways.set(gateway.name, gateway);
  }

  get(name: PaymentGateway): Gateway {
    const gateway = this.gateways.get(name);
    if (!gateway) {
      throw new Error(`Gateway not registered: ${name}`);
    }
    return gateway;
  }

  list(): Gateway[] {
    return [...this.gateways.values()];
  }
}
