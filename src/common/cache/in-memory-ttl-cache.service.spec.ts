import { InMemoryTtlCacheService } from './in-memory-ttl-cache.service';

describe('InMemoryTtlCacheService', () => {
  let cache: InMemoryTtlCacheService;

  beforeEach(() => {
    cache = new InMemoryTtlCacheService();
  });

  it('returns hit within ttl', () => {
    cache.set('k', { a: 1 }, 10);
    expect(cache.get<{ a: number }>('k')).toEqual({ a: 1 });
  });

  it('returns null after ttl expires', async () => {
    cache.set('k', { a: 1 }, 1);
    await new Promise((resolve) => setTimeout(resolve, 1100));
    expect(cache.get('k')).toBeNull();
  });
});
