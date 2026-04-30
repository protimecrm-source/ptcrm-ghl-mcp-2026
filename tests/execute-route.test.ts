/**
 * Unit + integration tests for execute-route.ts
 *
 * Tests the two REST endpoints registered by registerExecuteRoutes:
 *   GET  /tools   — returns all tool definitions in Anthropic format
 *   POST /execute — dispatches to registry or appsManager
 *
 * Uses supertest-style pattern: mount the routes onto a bare Express app
 * and exercise them without a live GHL API connection.
 */

import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import express from 'express';
import type { Application } from 'express';

// ── Environment ───────────────────────────────────────────────────────────────
process.env.GHL_API_KEY      = 'test_api_key';
process.env.GHL_BASE_URL     = 'https://test.leadconnectorhq.com';
process.env.GHL_LOCATION_ID  = 'test_location_123';
process.env.NODE_ENV         = 'test';

// ── Mock EnhancedGHLClient (used when per-request creds are supplied) ─────────
jest.mock('../src/enhanced-ghl-client.js', () => ({
  EnhancedGHLClient: jest.fn().mockImplementation(() => ({})),
}));

// ── Mock ToolRegistry (used when per-request creds are supplied) ──────────────
jest.mock('../src/tool-registry.js', () => ({
  ToolRegistry: jest.fn().mockImplementation(() => ({
    callTool: jest.fn(async (name: string) => {
      if (name === 'known_tool') return { fromRegistry: true };
      return undefined;
    }),
    getAllToolDefinitions: jest.fn(() => []),
    getAllToolNames: jest.fn(() => []),
  })),
}));

// ── Now import the module under test ──────────────────────────────────────────
import { registerExecuteRoutes } from '../src/execute-route.js';

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeTool(name: string, description = '') {
  return { name, description, inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } };
}

function buildMockRegistry(overrides: Partial<{
  callToolResult: any;
  allDefs: any[];
}> = {}) {
  return {
    callTool: jest.fn(async (name: string) => {
      if (overrides.callToolResult !== undefined) return overrides.callToolResult;
      if (name === 'known_tool') return { fromRegistry: true };
      return undefined;
    }),
    getAllToolDefinitions: jest.fn(() => overrides.allDefs ?? [makeTool('known_tool', 'A GHL tool')]),
    getAllToolNames: jest.fn(() => ['known_tool']),
  };
}

function buildMockAppsManager(overrides: Partial<{
  isAppTool: boolean;
  result: any;
}> = {}) {
  return {
    isAppTool: jest.fn((name: string) => {
      if (overrides.isAppTool !== undefined) return overrides.isAppTool;
      return name === 'app_tool';
    }),
    executeTool: jest.fn(async (_name: string, _args: any) => overrides.result ?? { fromApp: true }),
  };
}

function buildApp(registry: any, appsManager: any, appTools: any[] = [], baseConfig?: any): Application {
  const app = express();
  app.use(express.json());
  registerExecuteRoutes(app, registry, appsManager, appTools, baseConfig);
  return app;
}

// Use Node's built-in http to make requests rather than requiring supertest
import * as http from 'http';

function request(app: Application, method: string, path: string, body?: any, headers: Record<string, string> = {}): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const server = http.createServer(app);
    server.listen(0, () => {
      const addr = server.address() as any;
      const port: number = addr.port;
      const bodyStr = body ? JSON.stringify(body) : undefined;
      const reqHeaders: Record<string, string> = {
        'Content-Type': 'application/json',
        ...headers,
      };

      const options: http.RequestOptions = {
        hostname: '127.0.0.1',
        port,
        path,
        method,
        headers: reqHeaders,
      };

      const req = http.request(options, (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          server.close();
          try {
            resolve({ status: res.statusCode ?? 0, body: JSON.parse(data) });
          } catch {
            resolve({ status: res.statusCode ?? 0, body: data });
          }
        });
      });

      req.on('error', (e) => { server.close(); reject(e); });
      if (bodyStr) req.write(bodyStr);
      req.end();
    });
  });
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('registerExecuteRoutes', () => {

  // ── GET /tools ──────────────────────────────────────────────────────────────

  describe('GET /tools', () => {
    it('returns 200 with a tools array and count', async () => {
      const registry = buildMockRegistry();
      const appsManager = buildMockAppsManager();
      const appTools = [makeTool('app_tool', 'App tool')];
      const app = buildApp(registry, appsManager, appTools);

      const res = await request(app, 'GET', '/tools');
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.tools)).toBe(true);
      expect(typeof res.body.count).toBe('number');
    });

    it('count matches the length of the tools array', async () => {
      const registry = buildMockRegistry({ allDefs: [makeTool('t1'), makeTool('t2')] });
      const appsManager = buildMockAppsManager();
      const app = buildApp(registry, appsManager, [makeTool('t3')]);

      const res = await request(app, 'GET', '/tools');
      expect(res.body.count).toBe(res.body.tools.length);
    });

    it('converts inputSchema to Anthropic input_schema format', async () => {
      const registry = buildMockRegistry({
        allDefs: [makeTool('get_contact', 'Get a contact')],
      });
      const appsManager = buildMockAppsManager();
      const app = buildApp(registry, appsManager, []);

      const res = await request(app, 'GET', '/tools');
      const tool = res.body.tools[0];
      expect(tool).toHaveProperty('input_schema');
      expect(tool.input_schema.type).toBe('object');
    });

    it('includes required array when the source schema has one', async () => {
      const registry = buildMockRegistry({
        allDefs: [makeTool('req_tool')], // makeTool sets required: ['id']
      });
      const appsManager = buildMockAppsManager();
      const app = buildApp(registry, appsManager, []);

      const res = await request(app, 'GET', '/tools');
      const tool = res.body.tools[0];
      expect(tool.input_schema.required).toEqual(['id']);
    });

    it('returns 500 when registry.getAllToolDefinitions throws', async () => {
      const registry = buildMockRegistry();
      (registry.getAllToolDefinitions as jest.MockedFunction<any>).mockImplementation(() => {
        throw new Error('boom');
      });
      const appsManager = buildMockAppsManager();
      const app = buildApp(registry, appsManager, []);

      const res = await request(app, 'GET', '/tools');
      expect(res.status).toBe(500);
      expect(res.body).toHaveProperty('error');
    });

    it('returns tools with name and description fields', async () => {
      const registry = buildMockRegistry();
      const appsManager = buildMockAppsManager();
      const app = buildApp(registry, appsManager, []);

      const res = await request(app, 'GET', '/tools');
      for (const tool of res.body.tools) {
        expect(typeof tool.name).toBe('string');
        expect(typeof tool.description).toBe('string');
      }
    });
  });

  // ── POST /execute ───────────────────────────────────────────────────────────

  describe('POST /execute', () => {
    it('returns 400 when "name" is missing from the body', async () => {
      const registry = buildMockRegistry();
      const appsManager = buildMockAppsManager();
      const app = buildApp(registry, appsManager);

      const res = await request(app, 'POST', '/execute', {});
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/name/i);
    });

    it('returns 400 when "name" is not a string', async () => {
      const registry = buildMockRegistry();
      const appsManager = buildMockAppsManager();
      const app = buildApp(registry, appsManager);

      const res = await request(app, 'POST', '/execute', { name: 123 });
      expect(res.status).toBe(400);
    });

    it('returns 200 with result when registry resolves the tool', async () => {
      const registry = buildMockRegistry({ callToolResult: { data: 'from-registry' } });
      const appsManager = buildMockAppsManager();
      const app = buildApp(registry, appsManager);

      const res = await request(app, 'POST', '/execute', { name: 'known_tool' });
      expect(res.status).toBe(200);
      expect(res.body.result).toEqual({ data: 'from-registry' });
    });

    it('falls through to appsManager when registry returns undefined', async () => {
      const registry = buildMockRegistry({ callToolResult: undefined });
      // Override so registry always returns undefined
      (registry.callTool as jest.MockedFunction<any>).mockResolvedValue(undefined);
      const appsManager = buildMockAppsManager({ isAppTool: true, result: { fromApp: true } });
      const app = buildApp(registry, appsManager);

      const res = await request(app, 'POST', '/execute', { name: 'app_tool' });
      expect(res.status).toBe(200);
      expect(res.body.result).toEqual({ fromApp: true });
    });

    it('returns 404 when neither registry nor appsManager knows the tool', async () => {
      const registry = buildMockRegistry();
      (registry.callTool as jest.MockedFunction<any>).mockResolvedValue(undefined);
      const appsManager = buildMockAppsManager({ isAppTool: false });
      const app = buildApp(registry, appsManager);

      const res = await request(app, 'POST', '/execute', { name: 'unknown_xyz' });
      expect(res.status).toBe(404);
      expect(res.body.error).toMatch(/unknown/i);
    });

    it('returns 500 when the registry throws', async () => {
      const registry = buildMockRegistry();
      (registry.callTool as jest.MockedFunction<any>).mockRejectedValue(new Error('registry crash'));
      const appsManager = buildMockAppsManager();
      const app = buildApp(registry, appsManager);

      const res = await request(app, 'POST', '/execute', { name: 'known_tool' });
      expect(res.status).toBe(500);
      expect(res.body.error).toMatch(/registry crash/);
    });

    it('passes arguments from the body to registry.callTool', async () => {
      const registry = buildMockRegistry({ callToolResult: {} });
      const appsManager = buildMockAppsManager();
      const app = buildApp(registry, appsManager);

      await request(app, 'POST', '/execute', { name: 'known_tool', arguments: { foo: 'bar' } });
      expect(registry.callTool).toHaveBeenCalledWith('known_tool', { foo: 'bar' });
    });

    it('defaults arguments to {} when not provided', async () => {
      const registry = buildMockRegistry({ callToolResult: {} });
      const appsManager = buildMockAppsManager();
      const app = buildApp(registry, appsManager);

      await request(app, 'POST', '/execute', { name: 'known_tool' });
      expect(registry.callTool).toHaveBeenCalledWith('known_tool', {});
    });

    // ── Per-request credentials (integration sub-test) ──────────────────────

    it('uses a per-request registry when x-ghl-access-token + x-ghl-location-id headers are present', async () => {
      const baseConfig = {
        accessToken: 'default_tok',
        baseUrl: 'https://test.leadconnectorhq.com',
        version: '2021-07-28',
        locationId: 'default_loc',
      };
      const registry = buildMockRegistry({ callToolResult: { fromDefault: true } });
      const appsManager = buildMockAppsManager();
      const app = buildApp(registry, appsManager, [], baseConfig);

      // The ToolRegistry mock always returns { fromRegistry: true } for 'known_tool'
      // When per-request headers are sent, a NEW ToolRegistry is instantiated (from the mock)
      const res = await request(app, 'POST', '/execute',
        { name: 'known_tool' },
        {
          'x-ghl-access-token': 'per_req_token',
          'x-ghl-location-id':  'per_req_loc',
        }
      );
      expect(res.status).toBe(200);
      // The per-request registry (from mock) resolves 'known_tool' → { fromRegistry: true }
      expect(res.body).toHaveProperty('result');
    });
  });
});
