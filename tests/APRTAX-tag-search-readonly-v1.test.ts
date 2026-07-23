/**
 * APRTAX Tag Search Read-Only Route v1 — unit tests
 *
 * Proves, with mocked API calls only (no live GHL traffic, no contacts or
 * tags created):
 *  - exact tag filtering is used (filters.tags), never free-text query
 *  - pagination completes and totals aggregate correctly
 *  - PII never appears in returned evidence
 *  - API errors, scope errors, and invalid tag identity produce BLOCKED_*
 *  - no write method is ever called
 *  - workflow trigger evidence never treats an empty triggers array as proof
 */

import { TagEvidenceTools } from '../src/tools/tag-evidence-tools';

const LOCATION = '297FnIzfzd5yJQH5qCyY';
const TAG_ID = 'lLV9c8oIndZQQu1xEmA7';
const TAG_NAME = 'follow up';

interface MockClient {
  getConfig: jest.Mock;
  getLocationTag: jest.Mock;
  makeRequest: jest.Mock;
  addContactTags: jest.Mock;
  removeContactTags: jest.Mock;
  updateContact: jest.Mock;
  deleteContact: jest.Mock;
  createContact: jest.Mock;
}

function makeClient(): MockClient {
  return {
    getConfig: jest.fn().mockReturnValue({ locationId: LOCATION }),
    getLocationTag: jest.fn().mockResolvedValue({
      success: true,
      data: { tag: { id: TAG_ID, name: TAG_NAME, locationId: LOCATION } }
    }),
    makeRequest: jest.fn().mockResolvedValue({ success: true, data: { contacts: [], total: 0 } }),
    // Write methods — must NEVER be called by evidence tools
    addContactTags: jest.fn(),
    removeContactTags: jest.fn(),
    updateContact: jest.fn(),
    deleteContact: jest.fn(),
    createContact: jest.fn()
  };
}

function makeTools(client: MockClient): TagEvidenceTools {
  // Constructor may fail to init the workflow client in test env; that is fine.
  return new TagEvidenceTools(client as any);
}

function expectNoWrites(client: MockClient): void {
  expect(client.addContactTags).not.toHaveBeenCalled();
  expect(client.removeContactTags).not.toHaveBeenCalled();
  expect(client.updateContact).not.toHaveBeenCalled();
  expect(client.deleteContact).not.toHaveBeenCalled();
  expect(client.createContact).not.toHaveBeenCalled();
}

describe('search_contacts_by_tag — exact filtering', () => {
  test('uses filters.tags with the registry name and never a free-text query', async () => {
    const client = makeClient();
    const tools = makeTools(client);
    const result = await tools.searchContactsByTag({ location_id: LOCATION, tag_id: TAG_ID });

    expect(client.getLocationTag).toHaveBeenCalledWith(LOCATION, TAG_ID);
    expect(client.makeRequest).toHaveBeenCalledTimes(1);
    const [method, path, payload] = client.makeRequest.mock.calls[0];
    expect(method).toBe('POST');
    expect(path).toBe('/contacts/search');
    expect(payload.filters).toEqual([{ field: 'tags', operator: 'eq', value: TAG_NAME }]);
    expect(payload.query).toBeUndefined();
    expect(payload.pageLimit).toBe(100);
    expect(result.status).toBe('PASS');
    expect(result.match_type).toBe('exact_tag');
    expectNoWrites(client);
  });

  test('explicit zero: empty first page with total 0 is PASS with total_contacts 0', async () => {
    const client = makeClient();
    const tools = makeTools(client);
    const result = await tools.searchContactsByTag({ location_id: LOCATION, tag_id: TAG_ID });

    expect(result.status).toBe('PASS');
    expect(result.total_contacts).toBe(0);
    expect(result.api_reported_total).toBe(0);
    expect(result.pagination_complete).toBe(true);
    expect(result.pages_read).toBe(1);
  });

  test('tag_name mismatch against registry name is BLOCKED_AMBIGUOUS_MATCH', async () => {
    const client = makeClient();
    const tools = makeTools(client);
    const result = await tools.searchContactsByTag({
      location_id: LOCATION,
      tag_id: TAG_ID,
      tag_name: 'warm lead'
    });
    expect(result.status).toBe('BLOCKED_AMBIGUOUS_MATCH');
    expect(client.makeRequest).not.toHaveBeenCalled();
  });

  test('invalid tag ID (registry 404) is BLOCKED_AMBIGUOUS_MATCH', async () => {
    const client = makeClient();
    client.getLocationTag.mockRejectedValue(new Error('GHL API Error (404): Tag not found'));
    const tools = makeTools(client);
    const result = await tools.searchContactsByTag({ location_id: LOCATION, tag_id: 'bogus-id' });
    expect(result.status).toBe('BLOCKED_AMBIGUOUS_MATCH');
    expect(client.makeRequest).not.toHaveBeenCalled();
  });

  test('server returning a contact without the exact tag is BLOCKED_AMBIGUOUS_MATCH', async () => {
    const client = makeClient();
    client.makeRequest.mockResolvedValue({
      success: true,
      data: { contacts: [{ id: 'c1', tags: ['some-other-tag'] }], total: 1 }
    });
    const tools = makeTools(client);
    const result = await tools.searchContactsByTag({ location_id: LOCATION, tag_id: TAG_ID });
    expect(result.status).toBe('BLOCKED_AMBIGUOUS_MATCH');
    expect(result.total_contacts).toBeNull();
  });
});

describe('search_contacts_by_tag — location scope', () => {
  test('missing location_id is blocked', async () => {
    const client = makeClient();
    const tools = makeTools(client);
    const result = await tools.searchContactsByTag({ location_id: '', tag_id: TAG_ID });
    expect(result.status).toBe('BLOCKED_SCOPE');
  });

  test('wrong location_id is BLOCKED_SCOPE without any API call', async () => {
    const client = makeClient();
    const tools = makeTools(client);
    const result = await tools.searchContactsByTag({ location_id: 'someOtherLocation', tag_id: TAG_ID });
    expect(result.status).toBe('BLOCKED_SCOPE');
    expect(client.getLocationTag).not.toHaveBeenCalled();
    expect(client.makeRequest).not.toHaveBeenCalled();
  });
});

describe('search_contacts_by_tag — pagination', () => {
  test('paginates to completion and aggregates the total', async () => {
    const client = makeClient();
    const page = (ids: string[], total: number) => ({
      success: true,
      data: {
        contacts: ids.map((id, i) => ({
          id,
          tags: [TAG_NAME],
          searchAfter: [1000 + i, id]
        })),
        total
      }
    });
    client.makeRequest
      .mockResolvedValueOnce(page(['a', 'b'], 5))
      .mockResolvedValueOnce(page(['c', 'd'], 5))
      .mockResolvedValueOnce(page(['e'], 5));

    const tools = makeTools(client);
    const result = await tools.searchContactsByTag({
      location_id: LOCATION,
      tag_id: TAG_ID,
      page_size: 2
    });

    expect(result.status).toBe('PASS');
    expect(result.total_contacts).toBe(5);
    expect(result.api_reported_total).toBe(5);
    expect(result.pages_read).toBe(3);
    expect(result.pagination_complete).toBe(true);

    // Cursor advanced between calls using the last contact's searchAfter
    const secondPayload = client.makeRequest.mock.calls[1][2];
    expect(secondPayload.searchAfter).toEqual([1001, 'b']);
    expectNoWrites(client);
  });

  test('non-advancing cursor is BLOCKED_PAGINATION, never a partial PASS', async () => {
    const client = makeClient();
    client.makeRequest.mockResolvedValue({
      success: true,
      data: { contacts: [{ id: 'a', tags: [TAG_NAME] }, { id: 'b', tags: [TAG_NAME] }], total: 10 }
    });
    const tools = makeTools(client);
    // page_size 2, total 10, but contacts carry no searchAfter/dateAdded after first cursor
    const result = await tools.searchContactsByTag({
      location_id: LOCATION,
      tag_id: TAG_ID,
      page_size: 2
    });
    expect(result.status).toBe('BLOCKED_PAGINATION');
    expect(result.total_contacts).toBeNull();
  });

  test('aggregate/total mismatch is BLOCKED_PAGINATION', async () => {
    const client = makeClient();
    // short page (1 < page_size 2) but API claims total 3 → ambiguous
    client.makeRequest.mockResolvedValue({
      success: true,
      data: { contacts: [{ id: 'a', tags: [TAG_NAME] }], total: 3 }
    });
    const tools = makeTools(client);
    const result = await tools.searchContactsByTag({
      location_id: LOCATION,
      tag_id: TAG_ID,
      page_size: 2
    });
    expect(result.status).toBe('BLOCKED_PAGINATION');
  });
});

describe('search_contacts_by_tag — error classification', () => {
  test.each([
    [401, 'BLOCKED_AUTH'],
    [403, 'BLOCKED_SCOPE'],
    [404, 'BLOCKED_ROUTE_UNAVAILABLE']
  ])('HTTP %s on contact search is %s', async (code, expected) => {
    const client = makeClient();
    client.makeRequest.mockRejectedValue({ response: { status: code }, message: `HTTP ${code}` });
    const tools = makeTools(client);
    const result = await tools.searchContactsByTag({ location_id: LOCATION, tag_id: TAG_ID });
    expect(result.status).toBe(expected);
  });

  test(
    'persistent 500 is retried then BLOCKED_API_ERROR',
    async () => {
      const client = makeClient();
      client.makeRequest.mockRejectedValue({ response: { status: 500 }, message: 'server error' });
      const tools = makeTools(client);
      const result = await tools.searchContactsByTag({ location_id: LOCATION, tag_id: TAG_ID });
      expect(result.status).toBe('BLOCKED_API_ERROR');
      // 1 initial + 3 retries
      expect(client.makeRequest).toHaveBeenCalledTimes(4);
    },
    15000
  );
});

describe('search_contacts_by_tag — evidence sanitization', () => {
  test('evidence contains no contact IDs, emails, phones, or contact arrays', async () => {
    const client = makeClient();
    client.makeRequest.mockResolvedValue({
      success: true,
      data: {
        contacts: [
          {
            id: 'contact-abc-123',
            tags: [TAG_NAME],
            email: 'secret@example.com',
            phone: '+15550001111',
            firstName: 'Jane',
            lastName: 'Doe'
          }
        ],
        total: 1
      }
    });
    const tools = makeTools(client);
    const result = await tools.searchContactsByTag({ location_id: LOCATION, tag_id: TAG_ID });

    expect(result.status).toBe('PASS');
    expect(result.total_contacts).toBe(1);
    expect(result.contact_ids_included).toBe(false);
    expect(result.pii_included).toBe(false);

    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain('contact-abc-123');
    expect(serialized).not.toContain('secret@example.com');
    expect(serialized).not.toContain('+15550001111');
    expect(serialized).not.toContain('Jane');
    expect(serialized).not.toContain('Doe');
    expect((result as any).contacts).toBeUndefined();
  });
});

describe('get_workflow_trigger_evidence', () => {
  function withWorkflowClient(tools: TagEvidenceTools, getWorkflow: jest.Mock): void {
    (tools as any).workflowClient = { getWorkflow };
    (tools as any).workflowClientError = null;
  }

  test('empty triggers array is BLOCKED_MANUAL_UI_REQUIRED, not proof of absence', async () => {
    const client = makeClient();
    const tools = makeTools(client);
    withWorkflowClient(
      tools,
      jest.fn().mockResolvedValue({
        _id: 'wf1',
        name: 'Published listener',
        status: 'published',
        triggers: [],
        workflowData: { templates: [] }
      })
    );
    const result = await tools.getWorkflowTriggerEvidence({ workflow_id: 'wf1' });
    expect(result.evidence_status).toBe('BLOCKED_MANUAL_UI_REQUIRED');
    expect(result.triggers_key_present).toBe(true);
    expect(result.trigger_scope_exposed).toBe(false);
    expect(result.trigger_count).toBe(0);
  });

  test('returned triggers yield PASS with tag references extracted', async () => {
    const client = makeClient();
    const tools = makeTools(client);
    withWorkflowClient(
      tools,
      jest.fn().mockResolvedValue({
        _id: 'wf2',
        name: 'Tag triggered',
        status: 'draft',
        triggers: [{ type: 'contact_tag', data: { tags: ['warm lead'] } }]
      })
    );
    const result = await tools.getWorkflowTriggerEvidence({ workflow_id: 'wf2' });
    expect(result.evidence_status).toBe('PASS');
    expect(result.trigger_scope_exposed).toBe(true);
    expect(result.trigger_count).toBe(1);
    expect(result.tag_references.length).toBeGreaterThan(0);
    expect(result.tag_references[0].value).toContain('warm lead');
  });

  test('workflow read failure is BLOCKED_API_ERROR', async () => {
    const client = makeClient();
    const tools = makeTools(client);
    withWorkflowClient(tools, jest.fn().mockRejectedValue(new Error('boom')));
    const result = await tools.getWorkflowTriggerEvidence({ workflow_id: 'wf3' });
    expect(result.evidence_status).toBe('BLOCKED_API_ERROR');
  });
});
