import { RateLimiter } from './rate-limiter';

describe('RateLimiter', () => {
  it('blocks after the limit and recovers when the window passes', () => {
    const limiter = new RateLimiter(2, 1000);
    expect(limiter.take('a', 0)).toBe(true);
    expect(limiter.take('a', 100)).toBe(true);
    expect(limiter.take('a', 200)).toBe(false);
    expect(limiter.take('b', 200)).toBe(true);
    expect(limiter.take('a', 1001)).toBe(true);
  });
});
