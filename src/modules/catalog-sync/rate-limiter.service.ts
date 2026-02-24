import { Injectable } from '@nestjs/common';

@Injectable()
export class RateLimiterService {
  private nextAllowedAt = 0;

  async waitTurn(ratePerSecond: number): Promise<void> {
    const safeRate = Math.max(ratePerSecond, 0.0001);
    const intervalMs = Math.ceil(1000 / safeRate);
    const now = Date.now();
    const waitMs = Math.max(0, this.nextAllowedAt - now);

    this.nextAllowedAt = Math.max(now, this.nextAllowedAt) + intervalMs;

    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }
}
