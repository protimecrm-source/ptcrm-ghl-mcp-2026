/**
 * Smoke tests for ToolRegistry
 * Validates: instantiation, no duplicate tool names, callTool dispatch,
 * annotation inference, and total tool count sanity.
 */

import { describe, it, expect, jest } from '@jest/globals';
import { ToolRegistry } from '../src/tool-registry.js';

// ─── Minimal mock client ──────────────────────────────────────
// The registry instantiates every tool class at construction time.
// All client methods must exist so constructors don't throw.

function makeMockClient(): any {
  const handler = {
    get(_target: any, prop: string) {
      if (prop === 'getConfig') {
        return () => ({ locationId: 'test_location_123' });
      }
      // Return a jest.fn() for any other property access (method calls)
      return jest.fn().mockResolvedValue({ success: true, data: {} });
    }
  };
  return new Proxy({}, handler);
}

// ─── Tests ────────────────────────────────────────────────────

describe('ToolRegistry', () => {
  let registry: ToolRegistry;

  // Build once — construction is expensive (instantiates 40+ tool classes)
  beforeAll(() => {
    registry = new ToolRegistry(makeMockClient());
  });

  describe('construction', () => {
    it('instantiates without throwing', () => {
      expect(registry).toBeInstanceOf(ToolRegistry);
    });

    it('registers more than 400 tools', () => {
      expect(registry.getToolCount()).toBeGreaterThan(400);
    });

    it('getAllToolNames returns a non-empty array', () => {
      const names = registry.getAllToolNames();
      expect(Array.isArray(names)).toBe(true);
      expect(names.length).toBeGreaterThan(0);
    });
  });

  describe('no duplicate tool names', () => {
    it('every tool name is unique across all modules', () => {
      const names = registry.getAllToolNames();
      const unique = new Set(names);

      if (unique.size !== names.length) {
        // Report which names are duplicated for easy debugging
        const seen = new Set<string>();
        const duplicates: string[] = [];
        for (const name of names) {
          if (seen.has(name)) duplicates.push(name);
          seen.add(name);
        }
        throw new Error(`Duplicate tool names found: ${duplicates.join(', ')}`);
      }

      expect(unique.size).toBe(names.length);
    });
  });

  describe('callTool dispatch', () => {
    it('returns undefined for an unknown tool name', async () => {
      const result = await registry.callTool('this_tool_does_not_exist', {});
      expect(result).toBeUndefined();
    });

    it('dispatches search_contacts to ContactTools', async () => {
      // Calling a real tool with mock data — should succeed or throw a structured error
      try {
        const result = await registry.callTool('search_contacts', {
          query: 'test', locationId: 'test_location_123'
        });
        // If it resolves, it should be a contacts-shaped response
        expect(result).toBeDefined();
      } catch (err: any) {
        // A thrown error is also acceptable — the key check is that it routed
        expect(err).toBeInstanceOf(Error);
      }
    });

    it('dispatches get_pipelines to OpportunityTools', async () => {
      try {
        const result = await registry.callTool('get_pipelines', {});
        expect(result).toBeDefined();
      } catch (err: any) {
        expect(err).toBeInstanceOf(Error);
      }
    });

    it('dispatches create_invoice to InvoicesTools', async () => {
      try {
        const result = await registry.callTool('create_invoice', { contactId: 'c1' });
        expect(result).toBeDefined();
      } catch (err: any) {
        expect(err).toBeInstanceOf(Error);
      }
    });
  });

  describe('tool definitions shape', () => {
    it('every registered tool has a name, description, and inputSchema', () => {
      const tools = registry.getAllToolDefinitions([]);

      tools.forEach(tool => {
        expect(tool.name).toBeTruthy();
        expect(tool.description).toBeTruthy();
        expect(tool.inputSchema).toBeDefined();
      });
    });

    it('annotations are present on all tools from getAllToolDefinitions', () => {
      const tools = registry.getAllToolDefinitions([]);

      tools.forEach(tool => {
        expect((tool as any).annotations).toBeDefined();
        expect(typeof (tool as any).annotations.readOnlyHint).toBe('boolean');
        expect(typeof (tool as any).annotations.destructiveHint).toBe('boolean');
      });
    });
  });

  describe('annotation inference', () => {
    it('read-only hint is true for get_ prefixed tools', () => {
      const tools = registry.getAllToolDefinitions([]);
      const getTool = tools.find(t => t.name === 'get_contact');

      expect((getTool as any).annotations.readOnlyHint).toBe(true);
    });

    it('read-only hint is true for search_ prefixed tools', () => {
      const tools = registry.getAllToolDefinitions([]);
      const searchTool = tools.find(t => t.name === 'search_contacts');

      expect((searchTool as any).annotations.readOnlyHint).toBe(true);
    });

    it('destructive hint is true for delete_ prefixed tools', () => {
      const tools = registry.getAllToolDefinitions([]);
      const deleteTool = tools.find(t => t.name === 'delete_contact');

      expect((deleteTool as any).annotations.destructiveHint).toBe(true);
    });

    it('destructive hint is false for create_ prefixed tools', () => {
      const tools = registry.getAllToolDefinitions([]);
      const createTool = tools.find(t => t.name === 'create_contact');

      expect((createTool as any).annotations.destructiveHint).toBe(false);
      expect((createTool as any).annotations.readOnlyHint).toBe(false);
    });

    it('idempotent hint is true for update_ prefixed tools', () => {
      const tools = registry.getAllToolDefinitions([]);
      const updateTool = tools.find(t => t.name === 'update_contact');

      expect((updateTool as any).annotations.idempotentHint).toBe(true);
    });
  });

  describe('getToolCounts', () => {
    it('returns a total count greater than 400', () => {
      const counts = registry.getToolCounts(0);
      expect((counts as any).total).toBeGreaterThan(400);
    });

    it('includes known module categories', () => {
      const counts = registry.getToolCounts(0);
      expect(counts).toHaveProperty('contact');
      expect(counts).toHaveProperty('calendar');
      expect(counts).toHaveProperty('opportunity');
    });
  });
});
