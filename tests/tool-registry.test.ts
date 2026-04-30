/**
 * Unit tests for ToolRegistry.
 *
 * Strategy:
 *  - Mock every tool module that ToolRegistry imports. Because jest.mock()
 *    factories are hoisted before any variable declarations, each factory
 *    must be self-contained (no outer variable references).
 *  - The shared mock module is accessed after import via jest.requireMock().
 *  - Test annotation inference, callTool routing, and getToolCounts via
 *    ToolRegistry's public interface.
 */

import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';

// ── Environment (set before any module import) ────────────────────────────────
process.env.GHL_API_KEY     = 'test_api_key';
process.env.GHL_BASE_URL    = 'https://test.leadconnectorhq.com';
process.env.GHL_LOCATION_ID = 'test_location_123';
process.env.NODE_ENV        = 'test';

// ── Self-contained factory (hoisted by ts-jest, so NO outer references) ──────

/**
 * Each jest.mock() factory below must be entirely self-contained.
 * We build a tiny class whose instances expose the minimum surface
 * ToolRegistry needs: getToolDefinitions / getTools / executeTool / etc.
 *
 * We use a naming pattern so every module produces UNIQUE tool names,
 * preventing the toolToModule Map from overwriting itself and making
 * executeTool calls traceable per-module.
 */
function makeFactory(moduleId: string, toolNamePrefix: string, classExportKey: string) {
  return jest.fn(() => ({
    [classExportKey]: jest.fn().mockImplementation(function () {
      // Unique tool names per module to avoid collisions in toolToModule Map
      const names = [
        `${toolNamePrefix}_get`,
        `${toolNamePrefix}_create`,
        `${toolNamePrefix}_delete`,
        `${toolNamePrefix}_update`,
        `${toolNamePrefix}_search`,
        `${toolNamePrefix}_list`,
      ];
      const tools = names.map(n => ({ name: n, description: `${n} description`, inputSchema: { type: 'object', properties: {}, required: [] } }));
      const ok = async () => ({ result: 'ok' });
      return {
        getToolDefinitions: () => tools,
        getTools: () => tools,
        executeTool: jest.fn(ok),
        executeAssociationTool: jest.fn(ok),
        executeCustomFieldV2Tool: jest.fn(ok),
        executeWorkflowTool: jest.fn(ok),
        executeSurveyTool: jest.fn(ok),
        executeStoreTool: jest.fn(ok),
        executeProductsTool: jest.fn(ok),
        handleToolCall: jest.fn(ok),
        executeWorkflowBuilderTool: jest.fn(ok),
      };
    }),
  }));
}

// ── jest.mock calls (hoisted — factories must not reference outer scope) ──────

jest.mock('../src/tools/contact-tools.js', () => {
  const tools = [
    { name: 'contact_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } },
    { name: 'contact_create', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } },
    { name: 'contact_delete', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } },
    { name: 'contact_update', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } },
    { name: 'contact_search', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } },
    { name: 'contact_list', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } },
  ];
  const ContactTools = jest.fn().mockImplementation(function () {
    this.getToolDefinitions = () => tools;
    this.getTools = () => tools;
    this.executeTool = jest.fn(async () => ({ result: 'ok' }));
    this.handleToolCall = jest.fn(async () => ({ result: 'ok' }));
  });
  return { ContactTools };
});
jest.mock('../src/tools/conversation-tools.js',    () => ({ ConversationTools:     class { getToolDefinitions() { return [{ name: 'conversation_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/blog-tools.js',            () => ({ BlogTools:             class { getToolDefinitions() { return [{ name: 'blog_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/opportunity-tools.js',     () => ({ OpportunityTools:      class { getToolDefinitions() { return [{ name: 'opportunity_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/calendar-tools.js',        () => ({ CalendarTools:         class { getToolDefinitions() { return [{ name: 'calendar_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/email-tools.js',           () => ({ EmailTools:            class { getToolDefinitions() { return [{ name: 'email_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/location-tools.js',        () => ({ LocationTools:         class { getToolDefinitions() { return [{ name: 'location_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/email-isv-tools.js',       () => ({ EmailISVTools:         class { getToolDefinitions() { return [{ name: 'emailisv_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/social-media-tools.js',    () => ({ SocialMediaTools:      class { getToolDefinitions() { return [{ name: 'social_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/media-tools.js',           () => ({ MediaTools:            class { getToolDefinitions() { return [{ name: 'media_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/object-tools.js',          () => ({ ObjectTools:           class { getToolDefinitions() { return [{ name: 'object_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/association-tools.js',     () => ({ AssociationTools:      class { getToolDefinitions() { return [{ name: 'assoc_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeAssociationTool = jest.fn(async () => ({ result: 'ok' })); executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/custom-field-v2-tools.js', () => ({ CustomFieldV2Tools:    class { getToolDefinitions() { return [{ name: 'cfv2_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeCustomFieldV2Tool = jest.fn(async () => ({ result: 'ok' })); executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/workflow-tools.js',        () => ({ WorkflowTools:         class { getToolDefinitions() { return [{ name: 'workflow_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeWorkflowTool = jest.fn(async () => ({ result: 'ok' })); executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/survey-tools.js',          () => ({ SurveyTools:           class { getToolDefinitions() { return [{ name: 'survey_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeSurveyTool = jest.fn(async () => ({ result: 'ok' })); executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/store-tools.js',           () => ({ StoreTools:            class { getToolDefinitions() { return [{ name: 'store_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeStoreTool = jest.fn(async () => ({ result: 'ok' })); executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/products-tools.js',        () => ({ ProductsTools:         class { getToolDefinitions() { return [{ name: 'products_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeProductsTool = jest.fn(async () => ({ result: 'ok' })); executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/affiliates-tools.js',      () => ({ AffiliatesTools:       class { getToolDefinitions() { return [{ name: 'affiliates_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/businesses-tools.js',      () => ({ BusinessesTools:       class { getToolDefinitions() { return [{ name: 'businesses_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/campaigns-tools.js',       () => ({ CampaignsTools:        class { getToolDefinitions() { return [{ name: 'campaigns_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/companies-tools.js',       () => ({ CompaniesTools:        class { getToolDefinitions() { return [{ name: 'companies_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/courses-tools.js',         () => ({ CoursesTools:          class { getToolDefinitions() { return [{ name: 'courses_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/forms-tools.js',           () => ({ FormsTools:            class { getToolDefinitions() { return [{ name: 'forms_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/funnels-tools.js',         () => ({ FunnelsTools:          class { getToolDefinitions() { return [{ name: 'funnels_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/invoices-tools.js',        () => ({ InvoicesTools:         class { getToolDefinitions() { return [{ name: 'invoices_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/links-tools.js',           () => ({ LinksTools:            class { getToolDefinitions() { return [{ name: 'links_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/payments-tools.js',        () => ({ PaymentsTools:         class { getToolDefinitions() { return [{ name: 'payments_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/phone-tools.js',           () => ({ PhoneTools:            class { getToolDefinitions() { return [{ name: 'phone_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/reporting-tools.js',       () => ({ ReportingTools:        class { getToolDefinitions() { return [{ name: 'reporting_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/reputation-tools.js',      () => ({ ReputationTools:       class { getToolDefinitions() { return [{ name: 'reputation_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/saas-tools.js',            () => ({ SaasTools:             class { getToolDefinitions() { return [{ name: 'saas_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/smartlists-tools.js',      () => ({ SmartListsTools:       class { getToolDefinitions() { return [{ name: 'smartlists_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/snapshots-tools.js',       () => ({ SnapshotsTools:        class { getToolDefinitions() { return [{ name: 'snapshots_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/templates-tools.js',       () => ({ TemplatesTools:        class { getToolDefinitions() { return [{ name: 'templates_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/triggers-tools.js',        () => ({ TriggersTools:         class { getToolDefinitions() { return [{ name: 'triggers_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/users-tools.js',           () => ({ UsersTools:            class { getToolDefinitions() { return [{ name: 'users_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/webhooks-tools.js',        () => ({ WebhooksTools:         class { getToolDefinitions() { return [{ name: 'webhooks_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/workflow-builder-tools.js',() => ({ WorkflowBuilderTools:  class { getToolDefinitions() { return [{ name: 'wfbuilder_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeWorkflowBuilderTool = jest.fn(async () => ({ result: 'ok' })); executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/phone-system-tools.js',    () => ({ PhoneSystemTools:      class { getToolDefinitions() { return [{ name: 'phonesys_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/voice-ai-tools.js',        () => ({ VoiceAITools:          class { getToolDefinitions() { return [{ name: 'voiceai_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/proposals-tools.js',       () => ({ ProposalsTools:        class { getToolDefinitions() { return [{ name: 'proposals_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/custom-menus-tools.js',    () => ({ CustomMenusTools:      class { getToolDefinitions() { return [{ name: 'custommenus_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/marketplace-tools.js',     () => ({ MarketplaceTools:      class { getToolDefinitions() { return [{ name: 'marketplace_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));
jest.mock('../src/tools/agent-studio-tools.js',    () => ({ AgentStudioTools:      class { getToolDefinitions() { return [{ name: 'agentstudio_get', description: 'd', inputSchema: { type: 'object', properties: {}, required: [] } }]; } getTools() { return this.getToolDefinitions(); } executeTool = jest.fn(async () => ({ result: 'ok' })); handleToolCall = jest.fn(async () => ({ result: 'ok' })); }}));

// ── Mock GHL API client ───────────────────────────────────────────────────────
jest.mock('../src/clients/ghl-api-client.js', () => ({
  GHLApiClient: jest.fn().mockImplementation(() => ({})),
}));

// ── Import under test (after all mocks are registered) ───────────────────────
import { ToolRegistry } from '../src/tool-registry.js';

// ── McpServer mock helper ─────────────────────────────────────────────────────

function makeMockMcpServer() {
  const registered: string[] = [];
  return {
    registerTool: jest.fn((name: string, _config: any, _handler: any) => {
      registered.push(name);
    }),
    _registered: registered,
  };
}

// ── Helper: build a tool def for appTools ────────────────────────────────────

function makeAppTool(name: string) {
  return { name, description: `${name} description`, inputSchema: { type: 'object', properties: {}, required: [] } };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('ToolRegistry', () => {
  let registry: ToolRegistry;

  beforeEach(() => {
    registry = new ToolRegistry({} as any);
  });

  // ── Construction ──────────────────────────────────────────────────────────

  describe('constructor', () => {
    it('creates an instance without throwing', () => {
      expect(registry).toBeInstanceOf(ToolRegistry);
    });

    it('discovers tool definitions from all modules', () => {
      expect(registry.getToolCount()).toBeGreaterThan(0);
    });

    it('getAllToolNames returns an array of strings', () => {
      const names = registry.getAllToolNames();
      expect(Array.isArray(names)).toBe(true);
      for (const n of names) expect(typeof n).toBe('string');
    });

    it('getAllToolNames includes tools from mock modules', () => {
      const names = registry.getAllToolNames();
      // Each mock returns unique prefixed names; verify a sampling
      expect(names).toContain('contact_get');
      expect(names).toContain('contact_create');
      expect(names).toContain('contact_delete');
      expect(names).toContain('blog_get');
      expect(names).toContain('calendar_get');
    });

    it('getAllToolNames has no duplicate entries', () => {
      const names = registry.getAllToolNames();
      expect(names.length).toBe(new Set(names).size);
    });
  });

  // ── registerAll ──────────────────────────────────────────────────────────

  describe('registerAll', () => {
    it('returns a positive count matching getToolCount', () => {
      const server = makeMockMcpServer();
      const count = registry.registerAll(server as any);
      expect(count).toBeGreaterThan(0);
      expect(count).toBe(registry.getToolCount());
    });

    it('calls server.registerTool for each discovered tool', () => {
      const server = makeMockMcpServer();
      const count = registry.registerAll(server as any);
      expect(server.registerTool).toHaveBeenCalledTimes(count);
    });

    it('registered names match getAllToolNames', () => {
      const server = makeMockMcpServer();
      registry.registerAll(server as any);
      const registeredSet = new Set(server._registered);
      const expectedSet = new Set(registry.getAllToolNames());
      expect(registeredSet).toEqual(expectedSet);
    });
  });

  // ── callTool ─────────────────────────────────────────────────────────────

  describe('callTool', () => {
    it('returns undefined for an unknown tool name', async () => {
      const result = await registry.callTool('completely_unknown_xyz_tool', {});
      expect(result).toBeUndefined();
    });

    it('resolves to { result: "ok" } for a known mock tool', async () => {
      const result = await registry.callTool('contact_get', { id: '123' });
      expect(result).toEqual({ result: 'ok' });
    });

    it('propagates errors thrown by the underlying module', async () => {
      // Get the ContactTools constructor from the mock
      const { ContactTools } = jest.requireMock('../src/tools/contact-tools.js') as any;
      // Get the last instance created (the one used by registry)
      const instances = ContactTools.mock.instances;
      const instance = instances[instances.length - 1];

      // Make the next executeTool call throw
      instance.executeTool.mockImplementationOnce(() => {
        throw new Error('module error');
      });

      await expect(
        registry.callTool('contact_get', {})
      ).rejects.toThrow('module error');
    });

    it('forwards args to the underlying executeTool', async () => {
      const { ContactTools } = jest.requireMock('../src/tools/contact-tools.js') as any;
      const instances = ContactTools.mock.instances;
      const instance = instances[instances.length - 1];

      await registry.callTool('contact_get', { foo: 'bar' });
      expect(instance.executeTool).toHaveBeenCalledWith('contact_get', { foo: 'bar' });
    });
  });

  // ── getToolCounts ─────────────────────────────────────────────────────────

  describe('getToolCounts', () => {
    it('returns an object with a "total" key', () => {
      const counts = registry.getToolCounts(5);
      expect(counts).toHaveProperty('total');
    });

    it('total equals the sum of all module counts plus appToolCount', () => {
      const appToolCount = 3;
      const counts = registry.getToolCounts(appToolCount);
      const total = counts.total as number;
      const partialSum = Object.entries(counts)
        .filter(([k]) => k !== 'total' && k !== 'sections')
        .reduce((acc, [, v]) => acc + (typeof v === 'number' ? v : 0), 0);
      expect(partialSum).toBe(total);
    });

    it('includes an "apps" entry equal to appToolCount', () => {
      expect(registry.getToolCounts(7)['apps']).toBe(7);
    });

    it('includes a "sections" entry greater than 0', () => {
      const counts = registry.getToolCounts(0);
      expect(typeof counts['sections']).toBe('number');
      expect(counts['sections'] as number).toBeGreaterThan(0);
    });
  });

  // ── getAllToolDefinitions ─────────────────────────────────────────────────

  describe('getAllToolDefinitions', () => {
    it('returns an array', () => {
      expect(Array.isArray(registry.getAllToolDefinitions([]))).toBe(true);
    });

    it('merges appTools into the result', () => {
      const extra = [makeAppTool('view_dashboard')];
      const names = (registry.getAllToolDefinitions(extra as any) as any[]).map(d => d.name);
      expect(names).toContain('view_dashboard');
    });

    it('every definition has a non-empty name string', () => {
      const defs = registry.getAllToolDefinitions([]);
      for (const d of defs) {
        expect(typeof d.name).toBe('string');
        expect(d.name.length).toBeGreaterThan(0);
      }
    });

    it('attaches annotations to every tool definition', () => {
      const defs = registry.getAllToolDefinitions([]) as any[];
      for (const d of defs) {
        expect(d).toHaveProperty('annotations');
        expect(typeof d.annotations.readOnlyHint).toBe('boolean');
        expect(typeof d.annotations.destructiveHint).toBe('boolean');
        expect(typeof d.annotations.idempotentHint).toBe('boolean');
        expect(typeof d.annotations.openWorldHint).toBe('boolean');
      }
    });
  });

  // ── Annotation inference ──────────────────────────────────────────────────

  describe('annotation inference (via getAllToolDefinitions)', () => {
    function findDef(name: string) {
      return (registry.getAllToolDefinitions([]) as any[]).find(d => d.name === name);
    }

    it('marks *_get tools (get_ prefix) as readOnly=true', () => {
      // The mock contact module has 'contact_get' — but the prefix matters.
      // Let's test with a view_ and get_ prefixed tool via appTools.
      const def = (registry.getAllToolDefinitions([makeAppTool('get_contact')]) as any[])
        .find(d => d.name === 'get_contact');
      expect(def?.annotations?.readOnlyHint).toBe(true);
    });

    it('marks get_* tools as idempotent=true', () => {
      const def = (registry.getAllToolDefinitions([makeAppTool('get_contact')]) as any[])
        .find(d => d.name === 'get_contact');
      expect(def?.annotations?.idempotentHint).toBe(true);
    });

    it('marks get_* tools as destructive=false', () => {
      const def = (registry.getAllToolDefinitions([makeAppTool('get_contact')]) as any[])
        .find(d => d.name === 'get_contact');
      expect(def?.annotations?.destructiveHint).toBe(false);
    });

    it('marks delete_* tools as destructive=true', () => {
      const def = (registry.getAllToolDefinitions([makeAppTool('delete_contact')]) as any[])
        .find(d => d.name === 'delete_contact');
      expect(def?.annotations?.destructiveHint).toBe(true);
    });

    it('marks delete_* tools as readOnly=false', () => {
      const def = (registry.getAllToolDefinitions([makeAppTool('delete_contact')]) as any[])
        .find(d => d.name === 'delete_contact');
      expect(def?.annotations?.readOnlyHint).toBe(false);
    });

    it('marks delete_* tools as idempotent=true', () => {
      const def = (registry.getAllToolDefinitions([makeAppTool('delete_contact')]) as any[])
        .find(d => d.name === 'delete_contact');
      expect(def?.annotations?.idempotentHint).toBe(true);
    });

    it('marks search_* tools as readOnly=true', () => {
      const def = (registry.getAllToolDefinitions([makeAppTool('search_contacts')]) as any[])
        .find(d => d.name === 'search_contacts');
      expect(def?.annotations?.readOnlyHint).toBe(true);
    });

    it('marks list_* tools as readOnly=true', () => {
      const def = (registry.getAllToolDefinitions([makeAppTool('list_contacts')]) as any[])
        .find(d => d.name === 'list_contacts');
      expect(def?.annotations?.readOnlyHint).toBe(true);
    });

    it('marks create_* tools as readOnly=false', () => {
      const def = (registry.getAllToolDefinitions([makeAppTool('create_contact')]) as any[])
        .find(d => d.name === 'create_contact');
      expect(def?.annotations?.readOnlyHint).toBe(false);
    });

    it('marks create_* tools as destructive=false', () => {
      const def = (registry.getAllToolDefinitions([makeAppTool('create_contact')]) as any[])
        .find(d => d.name === 'create_contact');
      expect(def?.annotations?.destructiveHint).toBe(false);
    });

    it('marks update_* tools as idempotent=true', () => {
      const def = (registry.getAllToolDefinitions([makeAppTool('update_contact')]) as any[])
        .find(d => d.name === 'update_contact');
      expect(def?.annotations?.idempotentHint).toBe(true);
    });

    it('marks view_* tools as readOnly=true', () => {
      const def = (registry.getAllToolDefinitions([makeAppTool('view_dashboard')]) as any[])
        .find(d => d.name === 'view_dashboard');
      expect(def?.annotations?.readOnlyHint).toBe(true);
    });

    it('all tools have openWorldHint=true', () => {
      const defs = registry.getAllToolDefinitions([]) as any[];
      for (const d of defs) {
        expect(d.annotations.openWorldHint).toBe(true);
      }
    });

    it('void_invoice is marked as destructive', () => {
      const def = (registry.getAllToolDefinitions([makeAppTool('void_invoice')]) as any[])
        .find(d => d.name === 'void_invoice');
      expect(def?.annotations?.destructiveHint).toBe(true);
    });

    it('verify_email is marked as readOnly', () => {
      const def = (registry.getAllToolDefinitions([makeAppTool('verify_email')]) as any[])
        .find(d => d.name === 'verify_email');
      expect(def?.annotations?.readOnlyHint).toBe(true);
    });
  });
});
