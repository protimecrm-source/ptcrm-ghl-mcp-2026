/**
 * Unit tests for EnhancedGHLClient and the internal TTLCache.
 *
 * Strategy:
 *  - Mock the parent GHLApiClient (super.makeRequest) so no network calls occur.
 *  - Mock axios.create to avoid real HTTP agents being opened.
 *  - Test the cache, retry, rate-limit, and annotation logic in isolation.
 */

import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';

// ── Environment ───────────────────────────────────────────────────────────────
process.env.GHL_API_KEY      = 'test_api_key';
process.env.GHL_BASE_URL     = 'https://test.leadconnectorhq.com';
process.env.GHL_LOCATION_ID  = 'test_location_123';
process.env.NODE_ENV         = 'test';

// ── Mocks ─────────────────────────────────────────────────────────────────────

// Mock axios before any import so the module sees the mock
const mockInterceptorUse = jest.fn();
const mockAxiosInstance = {
  interceptors: {
    response: { use: mockInterceptorUse },
  },
};
jest.mock('axios', () => ({
  __esModule: true,
  default: { create: jest.fn(() => mockAxiosInstance) },
  create: jest.fn(() => mockAxiosInstance),
}));

// Mock http / https agents so no real sockets are opened
jest.mock('http',  () => ({ Agent: jest.fn().mockImplementation(() => ({})) }));
jest.mock('https', () => ({ Agent: jest.fn().mockImplementation(() => ({})) }));

// Mock parent GHLApiClient — we only care that super.makeRequest is callable
jest.mock('../src/clients/ghl-api-client.js', () => {
  return {
    GHLApiClient: class MockGHLApiClient {
      constructor(_config: any) {}
      async makeRequest(_method: any, _path: any, _body?: any): Promise<any> {
        return { success: true, data: { stub: true } };
      }
      async testConnection(): Promise<any> {
        return { success: true, data: {} };
      }
    },
  };
});

import { EnhancedGHLClient } from '../src/enhanced-ghl-client.js';

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeConfig(overrides: Partial<{
  accessToken: string;
  baseUrl: string;
  version: string;
  locationId: string;
}> = {}) {
  return {
    accessToken:  'tok_test',
    baseUrl:      'https://test.leadconnectorhq.com',
    version:      '2021-07-28',
    locationId:   'loc_test',
    ...overrides,
  };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('EnhancedGHLClient', () => {
  let client: EnhancedGHLClient;

  beforeEach(() => {
    jest.useFakeTimers();
    client = new EnhancedGHLClient(makeConfig());
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  // ── Constructor ─────────────────────────────────────────────────────────────

  describe('constructor', () => {
    it('creates an instance without throwing', () => {
      expect(client).toBeInstanceOf(EnhancedGHLClient);
    });

    it('registers interceptors on the enhanced axios instance', () => {
      // interceptors.response.use should be called exactly once in the constructor
      expect(mockInterceptorUse).toHaveBeenCalledTimes(1);
    });

    it('exposes getCacheStats returning expected shape', () => {
      const stats = client.getCacheStats();
      expect(stats).toHaveProperty('size');
      expect(stats).toHaveProperty('hits');
      expect(stats).toHaveProperty('misses');
      expect(stats).toHaveProperty('hitRate');
      expect(stats).toHaveProperty('rateLimit');
      expect(stats.rateLimit).toHaveProperty('remaining');
      expect(stats.rateLimit).toHaveProperty('limit');
    });

    it('reports unlimited rate limit initially', () => {
      const { rateLimit } = client.getCacheStats();
      expect(rateLimit.remaining).toBe('unlimited');
      expect(rateLimit.limit).toBe('unlimited');
    });
  });

  // ── makeRequest — caching ───────────────────────────────────────────────────

  describe('makeRequest — GET caching', () => {
    it('returns a successful response from the parent on first GET', async () => {
      const result = await client.makeRequest('GET', '/contacts/abc');
      expect(result).toMatchObject({ success: true, data: { stub: true } });
    });

    it('serves a second GET for the same path from the cache', async () => {
      // We'll spy on the inherited method to count invocations
      const spy = jest.spyOn(
        Object.getPrototypeOf(Object.getPrototypeOf(client)),
        'makeRequest'
      );
      spy.mockResolvedValue({ success: true, data: { stub: true } } as any);

      await client.makeRequest('GET', '/contacts/cache-test');
      await client.makeRequest('GET', '/contacts/cache-test');

      expect(spy).toHaveBeenCalledTimes(1); // second call hit cache
      spy.mockRestore();
    });

    it('does NOT cache a failed GET response', async () => {
      const spy = jest.spyOn(
        Object.getPrototypeOf(Object.getPrototypeOf(client)),
        'makeRequest'
      );
      spy.mockResolvedValue({ success: false, error: 'bad' } as any);

      await client.makeRequest('GET', '/contacts/fail-test');
      await client.makeRequest('GET', '/contacts/fail-test');

      expect(spy).toHaveBeenCalledTimes(2); // not cached because success=false
      spy.mockRestore();
    });

    it('cache hit increments hit counter', async () => {
      const spy = jest.spyOn(
        Object.getPrototypeOf(Object.getPrototypeOf(client)),
        'makeRequest'
      );
      spy.mockResolvedValue({ success: true, data: {} } as any);

      await client.makeRequest('GET', '/contacts/stats-test');
      const before = client.getCacheStats().hits;
      await client.makeRequest('GET', '/contacts/stats-test');
      const after  = client.getCacheStats().hits;
      expect(after).toBeGreaterThan(before);
      spy.mockRestore();
    });
  });

  // ── makeRequest — non-GET ───────────────────────────────────────────────────

  describe('makeRequest — non-GET (mutation) methods', () => {
    const methods = ['POST', 'PUT', 'PATCH', 'DELETE'] as const;

    for (const method of methods) {
      it(`${method} delegates to parent without caching`, async () => {
        const spy = jest.spyOn(
          Object.getPrototypeOf(Object.getPrototypeOf(client)),
          'makeRequest'
        );
        spy.mockResolvedValue({ success: true, data: {} } as any);

        await client.makeRequest(method, '/contacts/xyz');
        await client.makeRequest(method, '/contacts/xyz');

        // Both calls should reach the parent (no cache for mutations)
        expect(spy).toHaveBeenCalledTimes(2);
        spy.mockRestore();
      });
    }

    it('invalidates related cache entries after a POST', async () => {
      const spy = jest.spyOn(
        Object.getPrototypeOf(Object.getPrototypeOf(client)),
        'makeRequest'
      );
      spy.mockResolvedValue({ success: true, data: {} } as any);

      // Prime the cache with a GET
      await client.makeRequest('GET', '/v1/contacts/123');
      expect(spy).toHaveBeenCalledTimes(1);

      // POST to the same resource family — should invalidate
      await client.makeRequest('POST', '/v1/contacts/123', { email: 'a@b.com' });

      // GET again — cache should be invalidated → parent called again
      await client.makeRequest('GET', '/v1/contacts/123');
      expect(spy).toHaveBeenCalledTimes(3);
      spy.mockRestore();
    });
  });

  // ── getCacheStats ───────────────────────────────────────────────────────────

  describe('getCacheStats', () => {
    it('size increments after a successful GET', async () => {
      const spy = jest.spyOn(
        Object.getPrototypeOf(Object.getPrototypeOf(client)),
        'makeRequest'
      );
      spy.mockResolvedValue({ success: true, data: {} } as any);

      const before = client.getCacheStats().size;
      await client.makeRequest('GET', '/contacts/size-check');
      const after = client.getCacheStats().size;
      expect(after).toBe(before + 1);
      spy.mockRestore();
    });

    it('hitRate is "0%" when no requests have been made', () => {
      const freshClient = new EnhancedGHLClient(makeConfig());
      expect(freshClient.getCacheStats().hitRate).toBe('0%');
    });
  });

  // ── retry logic ─────────────────────────────────────────────────────────────

  describe('retry on 429 / 5xx', () => {
    it('retries on 429 and succeeds on the next attempt', async () => {
      jest.useRealTimers(); // real timers needed for actual promise resolution with retry delays

      const err429: any = new Error('Rate limit');
      err429.response = { status: 429 };

      const spy = jest.spyOn(
        Object.getPrototypeOf(Object.getPrototypeOf(client)),
        'makeRequest'
      );
      spy
        .mockRejectedValueOnce(err429)
        .mockResolvedValueOnce({ success: true, data: { retried: true } } as any);

      // Reduce retry delay for testing by using a new client and speeding up the clock
      const result = await client.makeRequest('GET', '/contacts/retry-test');
      expect(result).toMatchObject({ success: true, data: { retried: true } });
      expect(spy).toHaveBeenCalledTimes(2);
      spy.mockRestore();
    }, 30000);

    it('throws after MAX_RETRIES (3) with persistent errors', async () => {
      jest.useRealTimers();

      const err500: any = new Error('Server error');
      err500.response = { status: 500 };

      const spy = jest.spyOn(
        Object.getPrototypeOf(Object.getPrototypeOf(client)),
        'makeRequest'
      );
      spy.mockRejectedValue(err500);

      await expect(
        client.makeRequest('GET', '/contacts/always-fails')
      ).rejects.toThrow('Server error');

      // Called 4 times total: attempt 0,1,2,3 (initial + 3 retries)
      expect(spy).toHaveBeenCalledTimes(4);
      spy.mockRestore();
    }, 60000);

    it('does NOT retry on 4xx errors other than 429', async () => {
      jest.useRealTimers();

      const err404: any = new Error('Not found');
      err404.response = { status: 404 };

      const spy = jest.spyOn(
        Object.getPrototypeOf(Object.getPrototypeOf(client)),
        'makeRequest'
      );
      spy.mockRejectedValue(err404);

      await expect(
        client.makeRequest('GET', '/contacts/not-found')
      ).rejects.toThrow('Not found');

      expect(spy).toHaveBeenCalledTimes(1); // no retry
      spy.mockRestore();
    });
  });
});
