/**
 * Unit Tests for OpportunityTools
 * Covers all 11 opportunity management MCP tools.
 */

import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { OpportunityTools } from '../../src/tools/opportunity-tools.js';

// ─── Mock data ────────────────────────────────────────────────

const mockOpportunity = {
  id: 'opp_123',
  name: 'Test Deal',
  pipelineId: 'pipe_123',
  pipelineStageId: 'stage_123',
  contactId: 'contact_123',
  locationId: 'test_location_123',
  status: 'open' as const,
  monetaryValue: 5000,
  assignedTo: 'user_123',
  createdAt: '2024-01-01T00:00:00.000Z',
  updatedAt: '2024-01-01T00:00:00.000Z'
};

const mockPipeline = {
  id: 'pipe_123',
  name: 'Sales Pipeline',
  stages: [
    { id: 'stage_1', name: 'Lead' },
    { id: 'stage_2', name: 'Qualified' }
  ]
};

// ─── Mock client factory ──────────────────────────────────────

function makeMockClient() {
  return {
    getConfig: jest.fn().mockReturnValue({ locationId: 'test_location_123' }),
    searchOpportunities: jest.fn().mockResolvedValue({
      success: true,
      data: {
        opportunities: [mockOpportunity],
        meta: { total: 1, currentPage: 1 }
      }
    }),
    getPipelines: jest.fn().mockResolvedValue({
      success: true,
      data: { pipelines: [mockPipeline] }
    }),
    getOpportunity: jest.fn().mockResolvedValue({
      success: true,
      data: mockOpportunity
    }),
    createOpportunity: jest.fn().mockResolvedValue({
      success: true,
      data: { ...mockOpportunity, id: 'opp_new' }
    }),
    updateOpportunity: jest.fn().mockResolvedValue({
      success: true,
      data: { ...mockOpportunity, name: 'Updated Deal' }
    }),
    updateOpportunityStatus: jest.fn().mockResolvedValue({
      success: true,
      data: { succeded: true }
    }),
    deleteOpportunity: jest.fn().mockResolvedValue({
      success: true,
      data: { succeded: true }
    }),
    upsertOpportunity: jest.fn().mockResolvedValue({
      success: true,
      data: { opportunity: mockOpportunity, new: false }
    }),
    addOpportunityFollowers: jest.fn().mockResolvedValue({
      success: true,
      data: { followers: ['user_1', 'user_2'], followersAdded: ['user_2'] }
    }),
    removeOpportunityFollowers: jest.fn().mockResolvedValue({
      success: true,
      data: { followers: ['user_1'], followersRemoved: ['user_2'] }
    })
  };
}

// ─── Tests ────────────────────────────────────────────────────

describe('OpportunityTools', () => {
  let opportunityTools: OpportunityTools;
  let mockClient: ReturnType<typeof makeMockClient>;

  beforeEach(() => {
    mockClient = makeMockClient();
    opportunityTools = new OpportunityTools(mockClient as any);
  });

  describe('getToolDefinitions', () => {
    it('returns exactly 10 opportunity tool definitions', () => {
      const tools = opportunityTools.getToolDefinitions();
      expect(tools).toHaveLength(10);
    });

    it('includes all expected tool names', () => {
      const names = opportunityTools.getToolDefinitions().map(t => t.name);
      expect(names).toContain('search_opportunities');
      expect(names).toContain('get_pipelines');
      expect(names).toContain('get_opportunity');
      expect(names).toContain('create_opportunity');
      expect(names).toContain('update_opportunity_status');
      expect(names).toContain('delete_opportunity');
      expect(names).toContain('update_opportunity');
      expect(names).toContain('upsert_opportunity');
      expect(names).toContain('add_opportunity_followers');
      expect(names).toContain('remove_opportunity_followers');
    });

    it('every tool has name, description, and inputSchema', () => {
      opportunityTools.getToolDefinitions().forEach(tool => {
        expect(tool.name).toBeDefined();
        expect(tool.description).toBeDefined();
        expect(tool.inputSchema).toBeDefined();
        expect(tool.inputSchema.type).toBe('object');
      });
    });

    it('required fields are correct for create_opportunity', () => {
      const tool = opportunityTools.getToolDefinitions().find(t => t.name === 'create_opportunity')!;
      expect(tool.inputSchema.required).toEqual(expect.arrayContaining(['name', 'pipelineId', 'contactId']));
    });

    it('status enum contains expected values', () => {
      const tool = opportunityTools.getToolDefinitions().find(t => t.name === 'search_opportunities')!;
      expect(tool.inputSchema.properties.status.enum).toEqual(
        expect.arrayContaining(['open', 'won', 'lost', 'abandoned', 'all'])
      );
    });
  });

  describe('executeTool — routing', () => {
    it('throws for unknown tool name', async () => {
      await expect(opportunityTools.executeTool('bad_tool', {}))
        .rejects.toThrow('Unknown opportunity tool: bad_tool');
    });
  });

  describe('search_opportunities', () => {
    it('returns success with opportunities array and message', async () => {
      const result = await opportunityTools.executeTool('search_opportunities', {});

      expect(result.success).toBe(true);
      expect(result.opportunities).toHaveLength(1);
      expect(result.meta).toBeDefined();
      expect(result.message).toContain('Found 1 opportunities');
    });

    it('passes query parameters through to the client', async () => {
      await opportunityTools.executeTool('search_opportunities', {
        query: 'test deal',
        pipelineId: 'pipe_123',
        pipelineStageId: 'stage_1',
        contactId: 'contact_abc',
        status: 'open',
        assignedTo: 'user_abc',
        limit: 10
      });

      expect(mockClient.searchOpportunities).toHaveBeenCalledWith(
        expect.objectContaining({
          q: 'test deal',
          pipeline_id: 'pipe_123',
          pipeline_stage_id: 'stage_1',
          contact_id: 'contact_abc',
          status: 'open',
          assigned_to: 'user_abc',
          limit: 10
        })
      );
    });

    it('uses default limit of 20 when not specified', async () => {
      await opportunityTools.executeTool('search_opportunities', {});

      expect(mockClient.searchOpportunities).toHaveBeenCalledWith(
        expect.objectContaining({ limit: 20 })
      );
    });

    it('trims whitespace from query string', async () => {
      await opportunityTools.executeTool('search_opportunities', { query: '  deal  ' });

      expect(mockClient.searchOpportunities).toHaveBeenCalledWith(
        expect.objectContaining({ q: 'deal' })
      );
    });

    it('omits empty query string', async () => {
      await opportunityTools.executeTool('search_opportunities', { query: '   ' });

      const call = (mockClient.searchOpportunities.mock.calls[0] as any)[0];
      expect(call).not.toHaveProperty('q');
    });

    it('propagates API errors', async () => {
      mockClient.searchOpportunities.mockRejectedValueOnce(new Error('Network error'));

      await expect(opportunityTools.executeTool('search_opportunities', {}))
        .rejects.toThrow('Failed to search opportunities');
    });
  });

  describe('get_pipelines', () => {
    it('returns success with pipelines array', async () => {
      const result = await opportunityTools.executeTool('get_pipelines', {});

      expect(result.success).toBe(true);
      expect(result.pipelines).toHaveLength(1);
      expect(result.message).toContain('Retrieved 1 pipelines');
    });

    it('propagates API errors', async () => {
      mockClient.getPipelines.mockRejectedValueOnce(new Error('API down'));

      await expect(opportunityTools.executeTool('get_pipelines', {}))
        .rejects.toThrow('Failed to get pipelines');
    });
  });

  describe('get_opportunity', () => {
    it('returns success with opportunity data', async () => {
      const result = await opportunityTools.executeTool('get_opportunity', {
        opportunityId: 'opp_123'
      });

      expect(result.success).toBe(true);
      expect(result.opportunity.id).toBe('opp_123');
      expect(result.message).toBe('Opportunity retrieved successfully');
    });

    it('passes opportunityId to client', async () => {
      await opportunityTools.executeTool('get_opportunity', { opportunityId: 'opp_abc' });

      expect(mockClient.getOpportunity).toHaveBeenCalledWith('opp_abc');
    });

    it('propagates not-found errors', async () => {
      mockClient.getOpportunity.mockRejectedValueOnce(
        new Error('GHL API Error (404): Opportunity not found')
      );

      await expect(opportunityTools.executeTool('get_opportunity', { opportunityId: 'not_found' }))
        .rejects.toThrow('Failed to get opportunity');
    });
  });

  describe('create_opportunity', () => {
    const validParams = {
      name: 'New Deal',
      pipelineId: 'pipe_123',
      contactId: 'contact_123',
      status: 'open' as const,
      monetaryValue: 1000,
      assignedTo: 'user_123'
    };

    it('creates opportunity and returns with ID in message', async () => {
      const result = await opportunityTools.executeTool('create_opportunity', validParams);

      expect(result.success).toBe(true);
      expect(result.opportunity).toBeDefined();
      expect(result.message).toContain('Opportunity created successfully with ID:');
    });

    it('sends locationId from config', async () => {
      await opportunityTools.executeTool('create_opportunity', validParams);

      expect(mockClient.createOpportunity).toHaveBeenCalledWith(
        expect.objectContaining({ locationId: 'test_location_123' })
      );
    });

    it('defaults status to open when not provided', async () => {
      await opportunityTools.executeTool('create_opportunity', {
        name: 'Deal',
        pipelineId: 'pipe_123',
        contactId: 'contact_123'
      });

      expect(mockClient.createOpportunity).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'open' })
      );
    });

    it('propagates API errors', async () => {
      mockClient.createOpportunity.mockRejectedValueOnce(new Error('Validation failed'));

      await expect(opportunityTools.executeTool('create_opportunity', validParams))
        .rejects.toThrow('Failed to create opportunity');
    });
  });

  describe('update_opportunity_status', () => {
    it('updates status and returns success message', async () => {
      const result = await opportunityTools.executeTool('update_opportunity_status', {
        opportunityId: 'opp_123',
        status: 'won'
      });

      expect(result.success).toBe(true);
      expect(result.message).toBe('Opportunity status updated to won');
    });

    it('passes both opportunityId and status to client', async () => {
      await opportunityTools.executeTool('update_opportunity_status', {
        opportunityId: 'opp_123',
        status: 'lost'
      });

      expect(mockClient.updateOpportunityStatus).toHaveBeenCalledWith('opp_123', 'lost');
    });
  });

  describe('delete_opportunity', () => {
    it('deletes and returns success message', async () => {
      const result = await opportunityTools.executeTool('delete_opportunity', {
        opportunityId: 'opp_123'
      });

      expect(result.success).toBe(true);
      expect(result.message).toBe('Opportunity deleted successfully');
    });

    it('propagates 404 errors', async () => {
      mockClient.deleteOpportunity.mockRejectedValueOnce(
        new Error('GHL API Error (404): Not found')
      );

      await expect(opportunityTools.executeTool('delete_opportunity', { opportunityId: 'x' }))
        .rejects.toThrow('Failed to delete opportunity');
    });
  });

  describe('update_opportunity', () => {
    it('updates and returns updated opportunity', async () => {
      const result = await opportunityTools.executeTool('update_opportunity', {
        opportunityId: 'opp_123',
        name: 'Updated Deal',
        monetaryValue: 9999
      });

      expect(result.success).toBe(true);
      expect(result.opportunity).toBeDefined();
      expect(result.message).toBe('Opportunity updated successfully');
    });

    it('only sends provided fields (no undefined values)', async () => {
      await opportunityTools.executeTool('update_opportunity', {
        opportunityId: 'opp_123',
        name: 'New Name'
      });

      const updateArg = (mockClient.updateOpportunity.mock.calls[0] as any)[1];
      expect(updateArg).toEqual({ name: 'New Name' });
      expect(updateArg).not.toHaveProperty('pipelineId');
    });

    it('includes monetaryValue of 0 (falsy but valid)', async () => {
      await opportunityTools.executeTool('update_opportunity', {
        opportunityId: 'opp_123',
        monetaryValue: 0
      });

      const updateArg = (mockClient.updateOpportunity.mock.calls[0] as any)[1];
      expect(updateArg.monetaryValue).toBe(0);
    });
  });

  describe('upsert_opportunity', () => {
    it('returns isNew flag and correct message for existing opportunity', async () => {
      const result = await opportunityTools.executeTool('upsert_opportunity', {
        pipelineId: 'pipe_123',
        contactId: 'contact_123',
        name: 'Deal'
      });

      expect(result.success).toBe(true);
      expect(result.isNew).toBe(false);
      expect(result.message).toContain('updated');
    });

    it('reports "created" message when new opportunity is created', async () => {
      mockClient.upsertOpportunity.mockResolvedValueOnce({
        success: true,
        data: { opportunity: mockOpportunity, new: true }
      });

      const result = await opportunityTools.executeTool('upsert_opportunity', {
        pipelineId: 'pipe_123',
        contactId: 'contact_123'
      });

      expect(result.isNew).toBe(true);
      expect(result.message).toContain('created');
    });

    it('defaults status to open', async () => {
      await opportunityTools.executeTool('upsert_opportunity', {
        pipelineId: 'pipe_123',
        contactId: 'contact_123'
      });

      expect(mockClient.upsertOpportunity).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'open' })
      );
    });
  });

  describe('add_opportunity_followers', () => {
    it('adds followers and returns counts', async () => {
      const result = await opportunityTools.executeTool('add_opportunity_followers', {
        opportunityId: 'opp_123',
        followers: ['user_2']
      });

      expect(result.success).toBe(true);
      expect(result.followers).toBeDefined();
      expect(result.followersAdded).toBeDefined();
      expect(result.message).toContain('Added');
    });

    it('passes opportunityId and followers array to client', async () => {
      await opportunityTools.executeTool('add_opportunity_followers', {
        opportunityId: 'opp_abc',
        followers: ['u1', 'u2']
      });

      expect(mockClient.addOpportunityFollowers).toHaveBeenCalledWith('opp_abc', ['u1', 'u2']);
    });
  });

  describe('remove_opportunity_followers', () => {
    it('removes followers and returns counts', async () => {
      const result = await opportunityTools.executeTool('remove_opportunity_followers', {
        opportunityId: 'opp_123',
        followers: ['user_2']
      });

      expect(result.success).toBe(true);
      expect(result.followersRemoved).toBeDefined();
      expect(result.message).toContain('Removed');
    });

    it('passes opportunityId and followers array to client', async () => {
      await opportunityTools.executeTool('remove_opportunity_followers', {
        opportunityId: 'opp_xyz',
        followers: ['u3']
      });

      expect(mockClient.removeOpportunityFollowers).toHaveBeenCalledWith('opp_xyz', ['u3']);
    });
  });
});
