/**
 * Unit Tests for EnhancedGHLClient
 * Tests TTL caching, exponential-backoff retry, rate-limit preemption,
 * and cache invalidation on writes.
 *
 * Strategy: spy on GHLApiClient.prototype.makeRequest so no real HTTP is made.
 * Fake timers keep retry delays deterministic (Math.random mocked to 0).
 */

import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';
import { GHLApiClient } from '../src/clients/ghl-api-client.js';
import { EnhancedGHLClient } from '../src/enhanced-ghl-client.js';

// Prevent real HTTP from axiosInstance created inside constructors
jest.mock('axios', () => {
  const mockInstance = {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    patch: jest.fn(),
    delete: jest.fn(),
    interceptors: {
      request: { use: jest.fn() },
      response: { use: jest.fn() }
    }
  };
  const create = jest.fn(() => mockInstance);
  return { __esModule: true, default: { create }, create };
});

const TEST_CONFIG = {
  accessToken: 'test_token',
  baseUrl: 'https://test.leadconnectorhq.com',
  version: '2021-07-28',
  locationId: 'loc_test_123'
};

const OK_RESPONSE = { success: true, data: { id: 'res_1', value: 'ok' } };

function makeStatusError(status: number): Error {
  return Object.assign(
    new Error(`GHL API Error (${status}): test error`),
    { response: { status } }
  );
}

describe('EnhancedGHLClient', () => {
  let client: EnhancedGHLClient;
  let superMakeRequest: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(Math, 'random').mockReturnValue(0);

    client = new EnhancedGHLClient(TEST_CONFIG);

    // Intercept the parent's makeRequest — this is what makeRequestWithRetry calls
    superMakeRequest = jest.spyOn(GHLApiClient.prototype, 'makeRequest');
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  // ─── TTL Cache ────────────────────────────────────────────

  describe('TTL cache — GET requests', () => {
    it('returns cached result on second GET to same path', async () => {
      superMakeRequest.mockResolvedValue(OK_RESPONSE);

      const first = await client.makeRequest('GET', '/contacts/123');
      const second = await client.makeRequest('GET', '/contacts/123');

      expect(superMakeRequest).toHaveBeenCalledTimes(1);
      expect(first).toEqual(OK_RESPONSE);
      expect(second).toEqual(OK_RESPONSE);
    });

    it('does NOT share cache across different paths', async () => {
      superMakeRequest.mockResolvedValue(OK_RESPONSE);

      await client.makeRequest('GET', '/contacts/123');
      await client.makeRequest('GET', '/contacts/456');

      expect(superMakeRequest).toHaveBeenCalledTimes(2);
    });

    it('does not cache a failed (success: false) GET response', async () => {
      superMakeRequest
        .mockResolvedValueOnce({ success: false, error: { message: 'not found' } })
        .mockResolvedValueOnce(OK_RESPONSE);

      await client.makeRequest('GET', '/contacts/bad');
      const second = await client.makeRequest('GET', '/contacts/bad');

      expect(superMakeRequest).toHaveBeenCalledTimes(2);
      expect(second).toEqual(OK_RESPONSE);
    });

    it('does not cache non-GET requests', async () => {
      superMakeRequest.mockResolvedValue(OK_RESPONSE);

      await client.makeRequest('POST', '/contacts', { name: 'test' });
      await client.makeRequest('POST', '/contacts', { name: 'test' });

      expect(superMakeRequest).toHaveBeenCalledTimes(2);
    });
  });

  describe('cache invalidation', () => {
    it('invalidates GET cache after a write to the same resource base path', async () => {
      superMakeRequest.mockResolvedValue(OK_RESPONSE);

      // First GET — populates cache
      await client.makeRequest('GET', '/contacts/123');
      expect(superMakeRequest).toHaveBeenCalledTimes(1);

      // POST to same resource — should invalidate cache for /contacts
      await client.makeRequest('POST', '/contacts/123', {});
      expect(superMakeRequest).toHaveBeenCalledTimes(2);

      // Second GET — cache was invalidated, so parent is called again
      await client.makeRequest('GET', '/contacts/123');
      expect(superMakeRequest).toHaveBeenCalledTimes(3);
    });

    it('does not invalidate GET cache for unrelated resource paths', async () => {
      superMakeRequest.mockResolvedValue(OK_RESPONSE);

      await client.makeRequest('GET', '/contacts/123');
      await client.makeRequest('POST', '/conversations/456', {});
      await client.makeRequest('GET', '/contacts/123'); // should still be cached

      expect(superMakeRequest).toHaveBeenCalledTimes(2); // GET + POST, second GET from cache
    });
  });

  // ─── Retry with exponential backoff ──────────────────────

  describe('retry logic', () => {
    it('retries once on 429 and returns the successful response', async () => {
      superMakeRequest
        .mockRejectedValueOnce(makeStatusError(429))
        .mockResolvedValueOnce(OK_RESPONSE);

      const promise = client.makeRequest('GET', '/test/path');
      // BASE_DELAY * 2^0 = 1000ms, Math.random() = 0 → delay = 1000ms
      await jest.advanceTimersByTimeAsync(1500);
      const result = await promise;

      expect(superMakeRequest).toHaveBeenCalledTimes(2);
      expect(result).toEqual(OK_RESPONSE);
    });

    it('retries once on 500 and returns the successful response', async () => {
      superMakeRequest
        .mockRejectedValueOnce(makeStatusError(500))
        .mockResolvedValueOnce(OK_RESPONSE);

      const promise = client.makeRequest('GET', '/test/path');
      await jest.advanceTimersByTimeAsync(1500);
      const result = await promise;

      expect(superMakeRequest).toHaveBeenCalledTimes(2);
      expect(result).toEqual(OK_RESPONSE);
    });

    it('retries on 503 (5xx gateway error)', async () => {
      superMakeRequest
        .mockRejectedValueOnce(makeStatusError(503))
        .mockResolvedValueOnce(OK_RESPONSE);

      const promise = client.makeRequest('POST', '/test/path', {});
      await jest.advanceTimersByTimeAsync(1500);
      await promise;

      expect(superMakeRequest).toHaveBeenCalledTimes(2);
    });

    it('does NOT retry on 400 Bad Request', async () => {
      superMakeRequest.mockRejectedValueOnce(makeStatusError(400));

      await expect(client.makeRequest('GET', '/test/path')).rejects.toThrow('GHL API Error (400)');
      expect(superMakeRequest).toHaveBeenCalledTimes(1);
    });

    it('does NOT retry on 401 Unauthorized', async () => {
      superMakeRequest.mockRejectedValueOnce(makeStatusError(401));

      await expect(client.makeRequest('GET', '/test/path')).rejects.toThrow('GHL API Error (401)');
      expect(superMakeRequest).toHaveBeenCalledTimes(1);
    });

    it('does NOT retry on 404 Not Found', async () => {
      superMakeRequest.mockRejectedValueOnce(makeStatusError(404));

      await expect(client.makeRequest('GET', '/test/path')).rejects.toThrow('GHL API Error (404)');
      expect(superMakeRequest).toHaveBeenCalledTimes(1);
    });

    it('exhausts MAX_RETRIES (3) and then re-throws the error', async () => {
      superMakeRequest.mockRejectedValue(makeStatusError(429));

      const promise = client.makeRequest('GET', '/test/path');
      // Attach rejection handler immediately to prevent unhandled-rejection warnings
      // while fake timers are being advanced.
      const settled = promise.then(
        v => ({ ok: true, value: v }),
        e => ({ ok: false, error: e })
      );

      // attempt=0 → 1000ms, attempt=1 → 2000ms, attempt=2 → 4000ms → total 7000ms
      await jest.advanceTimersByTimeAsync(10000);

      const result = await settled;
      expect(result.ok).toBe(false);
      expect((result as any).error.message).toMatch('GHL API Error (429)');
      // 1 initial + 3 retries = 4 calls
      expect(superMakeRequest).toHaveBeenCalledTimes(4);
    });

    it('first retry uses 1000ms delay (BASE_DELAY * 2^0, Math.random=0)', async () => {
      superMakeRequest
        .mockRejectedValueOnce(makeStatusError(429))
        .mockResolvedValueOnce(OK_RESPONSE);

      const promise = client.makeRequest('GET', '/test/path');

      // 999ms is not enough — retry has not happened yet
      await jest.advanceTimersByTimeAsync(999);
      expect(superMakeRequest).toHaveBeenCalledTimes(1);

      // Cross the 1000ms threshold — retry should fire
      await jest.advanceTimersByTimeAsync(2);
      const result = await promise;
      expect(superMakeRequest).toHaveBeenCalledTimes(2);
      expect(result).toEqual(OK_RESPONSE);
    });
  });

  // ─── Rate limit preemption ────────────────────────────────

  describe('rate limit preemption', () => {
    it('waits before making a request when rate limit is nearly exhausted', async () => {
      superMakeRequest.mockResolvedValue(OK_RESPONSE);

      // Simulate rate limit nearly exhausted with reset 5 seconds away
      const resetAt = Date.now() + 5000;
      (client as any).rateLimit = { remaining: 1, limit: 100, resetAt };

      const callOrder: string[] = [];
      superMakeRequest.mockImplementation(async () => {
        callOrder.push('makeRequest');
        return OK_RESPONSE;
      });

      const promise = client.makeRequest('GET', '/test/path');
      callOrder.push('before-advance');
      await jest.advanceTimersByTimeAsync(6000);
      callOrder.push('after-advance');
      await promise;

      // makeRequest should have been called after the wait
      expect(callOrder.indexOf('makeRequest')).toBeGreaterThan(
        callOrder.indexOf('before-advance')
      );
    });

    it('skips preemptive wait when rate limit is not exhausted', async () => {
      superMakeRequest.mockResolvedValue(OK_RESPONSE);

      // remaining = Infinity by default (no preemptive wait)
      const result = await client.makeRequest('GET', '/test/path');

      expect(superMakeRequest).toHaveBeenCalledTimes(1);
      expect(result).toEqual(OK_RESPONSE);
    });
  });

  // ─── getCacheStats ────────────────────────────────────────

  describe('getCacheStats', () => {
    it('returns the expected shape with default values', () => {
      const stats = client.getCacheStats();

      expect(stats).toMatchObject({
        size: expect.any(Number),
        maxSize: expect.any(Number),
        hits: expect.any(Number),
        misses: expect.any(Number),
        hitRate: expect.any(String),
        rateLimit: {
          remaining: 'unlimited',
          limit: 'unlimited'
        }
      });
    });

    it('tracks cache hits and misses accurately', async () => {
      superMakeRequest.mockResolvedValue(OK_RESPONSE);

      await client.makeRequest('GET', '/contacts/111'); // miss
      await client.makeRequest('GET', '/contacts/111'); // hit
      await client.makeRequest('GET', '/contacts/222'); // miss

      const stats = client.getCacheStats();
      expect(stats.hits).toBe(1);
      expect(stats.misses).toBe(2);
      expect(stats.hitRate).toBe('33%');
    });

    it('reports correct cache size after multiple GETs', async () => {
      superMakeRequest.mockResolvedValue(OK_RESPONSE);

      await client.makeRequest('GET', '/contacts/a');
      await client.makeRequest('GET', '/contacts/b');
      await client.makeRequest('GET', '/contacts/c');

      const stats = client.getCacheStats();
      expect(stats.size).toBe(3);
    });
  });
});
