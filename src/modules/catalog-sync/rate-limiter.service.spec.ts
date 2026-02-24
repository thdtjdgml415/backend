import { RateLimiterService } from './rate-limiter.service';

describe('RateLimiterService', () => {
  it('limits request pacing', async () => {
    const limiter = new RateLimiterService();

    const start = Date.now();
    await limiter.waitTurn(2);
    await limiter.waitTurn(2);
    const elapsed = Date.now() - start;

    expect(elapsed).toBeGreaterThanOrEqual(450);
  });
});
