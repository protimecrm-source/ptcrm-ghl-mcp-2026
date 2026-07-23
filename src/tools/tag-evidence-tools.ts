/**
 * Tag Evidence Tools — READ-ONLY audit evidence collection
 *
 * Built for the APRTAX tag-governance preflight (Wave 1). Provides
 * tag-scoped contact counting with exact-match verification and
 * workflow trigger-scope evidence. These tools never write to GHL:
 * every underlying request is a GET or a search POST.
 *
 * Evidence responses are sanitized: no contact IDs, no PII, no message
 * bodies — aggregate counts, pagination metadata, tag identity, and
 * status only.
 */

import { Tool } from '@modelcontextprotocol/sdk/types.js';
import { GHLApiClient } from '../clients/ghl-api-client.js';
import { WorkflowBuilderClient } from '../clients/workflow-builder-client.js';
import { GHLContact } from '../types/ghl-types.js';

// ─── Evidence types ─────────────────────────────────────────

export type TagSearchStatus =
  | 'PASS'
  | 'BLOCKED_ROUTE_UNAVAILABLE'
  | 'BLOCKED_SCOPE'
  | 'BLOCKED_AUTH'
  | 'BLOCKED_PAGINATION'
  | 'BLOCKED_AMBIGUOUS_MATCH'
  | 'BLOCKED_API_ERROR';

export interface TagSearchEvidence {
  mode: 'read_only';
  location_id: string;
  tag_id: string;
  tag_name: string | null;
  match_type: 'exact_tag';
  total_contacts: number | null;
  api_reported_total: number | null;
  pages_read: number;
  page_size: number;
  pagination_complete: boolean;
  contact_ids_included: false;
  pii_included: false;
  evidence_timestamp: string;
  api_route: string;
  status: TagSearchStatus;
  blocked_reason?: string;
}

export interface TriggerEvidence {
  workflow_id: string;
  workflow_name?: string;
  status: string;
  trigger_scope_exposed: boolean;
  triggers_key_present: boolean;
  trigger_count: number;
  tag_references: Array<{ path: string; field: string; value: string }>;
  raw_top_level_keys: string[];
  trigger_storage: {
    triggers_file_path_present: boolean;
    trigger_bucket_migrated: boolean | null;
    note: string;
  };
  pii_included: false;
  evidence_timestamp: string;
  api_route: string;
  evidence_status: 'PASS' | 'BLOCKED_MANUAL_UI_REQUIRED' | 'BLOCKED_API_ERROR';
  blocked_reason?: string;
}

const MAX_PAGES = 200;
const MAX_RETRIES = 3;
const CONTACT_SEARCH_ROUTE =
  'POST /contacts/search (filters: [{field: tags, operator: eq, value: <exact name>}], searchAfter pagination) ' +
  '+ GET /locations/{locationId}/tags/{tagId} identity resolution';
const WORKFLOW_ROUTE = 'GET workflow/{locationId}/{workflowId} (internal read)';

function nowIso(): string {
  return new Date().toISOString();
}

function normalizeTagName(name: string): string {
  return name.trim().toLowerCase();
}

/** Extract an HTTP status code from client errors ("GHL API Error (404): ...") or error objects. */
export function extractStatusCode(err: unknown): number | null {
  const anyErr = err as any;
  if (typeof anyErr?.statusCode === 'number') return anyErr.statusCode;
  if (typeof anyErr?.response?.status === 'number') return anyErr.response.status;
  const m = /\((\d{3})\)/.exec(anyErr?.message || '');
  return m ? parseInt(m[1], 10) : null;
}

export function classifyStatusCode(code: number | null): TagSearchStatus {
  if (code === 401) return 'BLOCKED_AUTH';
  if (code === 403) return 'BLOCKED_SCOPE';
  if (code === 404 || code === 405 || code === 501) return 'BLOCKED_ROUTE_UNAVAILABLE';
  return 'BLOCKED_API_ERROR';
}

function isRetryable(code: number | null): boolean {
  return code === 429 || (code !== null && code >= 500);
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

// ─── Tool class ─────────────────────────────────────────────

export class TagEvidenceTools {
  private workflowClient: WorkflowBuilderClient | null = null;
  private workflowClientError: string | null = null;

  constructor(private ghlClient: GHLApiClient) {
    try {
      this.workflowClient = WorkflowBuilderClient.fromEnv();
    } catch (err: any) {
      this.workflowClientError = err?.message || 'workflow client init failed';
    }
  }

  getToolDefinitions(): Tool[] {
    return [
      {
        name: 'search_contacts_by_tag',
        description:
          'READ-ONLY audit evidence: count contacts carrying an EXACT tag. Resolves the tag ID to its ' +
          'registry name, filters contacts server-side by that exact tag, verifies every returned contact ' +
          'actually carries the tag, and paginates to completion. Returns aggregate counts and pagination ' +
          'metadata only — never contact IDs or PII. Never falls back to free-text search. ' +
          'Statuses: PASS or BLOCKED_* (route/auth/scope/pagination/ambiguous/api-error).',
        inputSchema: {
          type: 'object',
          properties: {
            location_id: { type: 'string', description: 'GHL location ID (must match the configured location)' },
            tag_id: { type: 'string', description: 'Exact tag ID from the location tag registry' },
            tag_name: {
              type: 'string',
              description: 'Optional expected tag name; cross-checked against the registry name for tag_id'
            },
            page_size: { type: 'number', description: 'Page size for pagination (1-500, default 100)' }
          },
          required: ['location_id', 'tag_id']
        }
      },
      {
        name: 'get_workflow_trigger_evidence',
        description:
          'READ-ONLY audit evidence: report whether a workflow read exposes trigger configuration. ' +
          'Returns trigger_scope_exposed, trigger count, any tag references inside trigger definitions, ' +
          'and the raw top-level keys of the workflow document. Does not modify workflows. ' +
          'If the endpoint does not expose triggers, returns BLOCKED_MANUAL_UI_REQUIRED — ' +
          'an empty triggers array is NOT treated as confirmed absence.',
        inputSchema: {
          type: 'object',
          properties: {
            workflow_id: { type: 'string', description: 'Workflow ID to inspect (read-only)' }
          },
          required: ['workflow_id']
        }
      }
    ];
  }

  async executeTool(name: string, params: Record<string, unknown>): Promise<unknown> {
    switch (name) {
      case 'search_contacts_by_tag':
        return this.searchContactsByTag(params);
      case 'get_workflow_trigger_evidence':
        return this.getWorkflowTriggerEvidence(params);
      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  }

  // ─── search_contacts_by_tag ─────────────────────────────

  async searchContactsByTag(params: Record<string, unknown>): Promise<TagSearchEvidence> {
    const locationId = String(params.location_id || '').trim();
    const tagId = String(params.tag_id || '').trim();
    const expectedName = params.tag_name != null ? String(params.tag_name) : null;
    const pageSize = Math.min(Math.max(Number(params.page_size) || 100, 1), 500);

    const blocked = (
      status: TagSearchStatus,
      reason: string,
      partial: Partial<TagSearchEvidence> = {}
    ): TagSearchEvidence => ({
      mode: 'read_only',
      location_id: locationId,
      tag_id: tagId,
      tag_name: null,
      match_type: 'exact_tag',
      total_contacts: null,
      api_reported_total: null,
      pages_read: 0,
      page_size: pageSize,
      pagination_complete: false,
      contact_ids_included: false,
      pii_included: false,
      evidence_timestamp: nowIso(),
      api_route: CONTACT_SEARCH_ROUTE,
      status,
      blocked_reason: reason,
      ...partial
    });

    if (!locationId) return blocked('BLOCKED_SCOPE', 'location_id is required');
    if (!tagId) return blocked('BLOCKED_AMBIGUOUS_MATCH', 'tag_id is required');

    // Location guard: the credential is location-scoped; refuse cross-location queries.
    const configuredLocation = this.ghlClient.getConfig().locationId;
    if (configuredLocation && locationId !== configuredLocation) {
      return blocked(
        'BLOCKED_SCOPE',
        'location_id does not match the configured location scope of this credential'
      );
    }

    // Step 1 — resolve exact tag identity from the registry (never trust the name alone).
    let registryName: string;
    try {
      const tagResp = await this.ghlClient.getLocationTag(locationId, tagId);
      const tag = (tagResp.data as any)?.tag ?? tagResp.data;
      registryName = typeof tag?.name === 'string' ? tag.name : '';
      if (!registryName) {
        return blocked('BLOCKED_AMBIGUOUS_MATCH', 'tag registry lookup returned no tag name for tag_id');
      }
    } catch (err) {
      const code = extractStatusCode(err);
      if (code === 400 || code === 404 || code === 422) {
        return blocked('BLOCKED_AMBIGUOUS_MATCH', `tag_id not found in registry (HTTP ${code})`);
      }
      return blocked(classifyStatusCode(code), `tag registry lookup failed (HTTP ${code ?? 'unknown'})`);
    }

    if (expectedName !== null && normalizeTagName(expectedName) !== normalizeTagName(registryName)) {
      return blocked(
        'BLOCKED_AMBIGUOUS_MATCH',
        `tag_name "${expectedName}" does not match registry name "${registryName}" for tag_id ${tagId}`,
        { tag_name: registryName }
      );
    }

    // Step 2 — paginated exact-tag search using the official GHL filter format:
    // POST /contacts/search { filters: [{ field: 'tags', operator: 'eq', value: <name> }] }.
    // This is a tag FILTER, never free-text query. (The legacy object-shaped
    // filters payload is rejected by the live API with HTTP 400/500.)
    const exactName = registryName;
    const wanted = normalizeTagName(exactName);
    let counted = 0;
    let apiTotal: number | null = null;
    let pagesRead = 0;
    let searchAfter: unknown[] | undefined;

    while (pagesRead < MAX_PAGES) {
      const body: Record<string, unknown> = {
        locationId,
        pageLimit: pageSize,
        filters: [{ field: 'tags', operator: 'eq', value: exactName }]
      };
      if (searchAfter) body.searchAfter = searchAfter;

      let data: { contacts?: GHLContact[]; total?: number } | null = null;
      let lastError: string | null = null;

      for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
        try {
          const resp = await this.ghlClient.makeRequest<{ contacts?: GHLContact[]; total?: number }>(
            'POST',
            '/contacts/search',
            body
          );
          if (resp.success && resp.data) {
            data = resp.data;
            break;
          }
          lastError = (resp as any)?.error?.message || 'unknown error';
          const code = (resp as any)?.error?.statusCode ?? null;
          if (isRetryable(code) && attempt < MAX_RETRIES) {
            await sleep(1000 * 2 ** attempt);
            continue;
          }
          return blocked(classifyStatusCode(code), `contact search failed (HTTP ${code ?? 'unknown'}): ${lastError}`, {
            tag_name: exactName,
            pages_read: pagesRead
          });
        } catch (err) {
          const code = extractStatusCode(err);
          if (isRetryable(code) && attempt < MAX_RETRIES) {
            await sleep(1000 * 2 ** attempt);
            continue;
          }
          return blocked(classifyStatusCode(code), `contact search failed (HTTP ${code ?? 'unknown'})`, {
            tag_name: exactName,
            pages_read: pagesRead
          });
        }
      }

      if (!data) {
        return blocked('BLOCKED_API_ERROR', `contact search exhausted retries: ${lastError ?? 'no response'}`, {
          tag_name: exactName,
          pages_read: pagesRead
        });
      }

      const contacts: GHLContact[] = Array.isArray(data.contacts) ? data.contacts : [];
      apiTotal = typeof data.total === 'number' ? data.total : apiTotal;
      pagesRead++;

      // Exact-match verification: every returned contact must actually carry the exact tag.
      for (const contact of contacts) {
        const tags = Array.isArray(contact.tags) ? contact.tags : [];
        if (!tags.some(t => normalizeTagName(String(t)) === wanted)) {
          return blocked(
            'BLOCKED_AMBIGUOUS_MATCH',
            'server returned a contact that does not carry the exact tag — tag filter cannot be trusted as exact',
            { tag_name: exactName, pages_read: pagesRead, api_reported_total: apiTotal }
          );
        }
      }
      counted += contacts.length;

      // Explicit zero: first page empty AND API-reported total is exactly 0.
      if (contacts.length === 0) break;
      if (contacts.length < pageSize) break;
      if (apiTotal !== null && counted >= apiTotal) break;

      // Advance cursor from the last contact's searchAfter array.
      const last: any = contacts[contacts.length - 1];
      const nextCursor: unknown[] | undefined =
        Array.isArray(last?.searchAfter) && last.searchAfter.length > 0 ? last.searchAfter : undefined;
      if (!nextCursor || JSON.stringify(nextCursor) === JSON.stringify(searchAfter)) {
        return blocked(
          'BLOCKED_PAGINATION',
          'cannot advance pagination cursor (missing or non-advancing searchAfter) — count would be partial',
          { tag_name: exactName, pages_read: pagesRead, api_reported_total: apiTotal }
        );
      }
      searchAfter = nextCursor;
    }

    if (pagesRead >= MAX_PAGES && apiTotal !== null && counted < apiTotal) {
      return blocked('BLOCKED_PAGINATION', `page cap (${MAX_PAGES}) reached before pagination completed`, {
        tag_name: exactName,
        pages_read: pagesRead,
        api_reported_total: apiTotal
      });
    }

    if (apiTotal !== null && counted !== apiTotal) {
      return blocked(
        'BLOCKED_PAGINATION',
        `aggregated count (${counted}) does not equal API-reported total (${apiTotal}) — result ambiguous`,
        { tag_name: exactName, pages_read: pagesRead, api_reported_total: apiTotal }
      );
    }

    return {
      mode: 'read_only',
      location_id: locationId,
      tag_id: tagId,
      tag_name: exactName,
      match_type: 'exact_tag',
      total_contacts: counted,
      api_reported_total: apiTotal ?? counted,
      pages_read: pagesRead,
      page_size: pageSize,
      pagination_complete: true,
      contact_ids_included: false,
      pii_included: false,
      evidence_timestamp: nowIso(),
      api_route: CONTACT_SEARCH_ROUTE,
      status: 'PASS'
    };
  }

  // ─── get_workflow_trigger_evidence ──────────────────────

  async getWorkflowTriggerEvidence(params: Record<string, unknown>): Promise<TriggerEvidence> {
    const workflowId = String(params.workflow_id || '').trim();
    const base: Omit<TriggerEvidence, 'evidence_status'> = {
      workflow_id: workflowId,
      status: 'UNKNOWN',
      trigger_scope_exposed: false,
      triggers_key_present: false,
      trigger_count: 0,
      tag_references: [],
      raw_top_level_keys: [],
      trigger_storage: {
        triggers_file_path_present: false,
        trigger_bucket_migrated: null,
        note: 'not inspected'
      },
      pii_included: false,
      evidence_timestamp: nowIso(),
      api_route: WORKFLOW_ROUTE
    };

    if (!workflowId) {
      return { ...base, evidence_status: 'BLOCKED_API_ERROR', blocked_reason: 'workflow_id is required' };
    }
    if (!this.workflowClient) {
      return {
        ...base,
        evidence_status: 'BLOCKED_API_ERROR',
        blocked_reason: `workflow client unavailable: ${this.workflowClientError}`
      };
    }

    let raw: Record<string, unknown>;
    try {
      raw = (await this.workflowClient.getWorkflow(workflowId)) as unknown as Record<string, unknown>;
    } catch (err: any) {
      return {
        ...base,
        evidence_status: 'BLOCKED_API_ERROR',
        blocked_reason: `workflow read failed: ${String(err?.message || err).slice(0, 300)}`
      };
    }

    const keys = Object.keys(raw);
    const triggersKeyPresent = Object.prototype.hasOwnProperty.call(raw, 'triggers');
    const triggers = Array.isArray(raw.triggers) ? (raw.triggers as unknown[]) : [];

    // Scan trigger definitions for tag-related fields. Values are tag names/IDs, not PII.
    const tagRefs: TriggerEvidence['tag_references'] = [];
    const scan = (node: unknown, path: string): void => {
      if (Array.isArray(node)) {
        node.forEach((v, i) => scan(v, `${path}[${i}]`));
      } else if (node && typeof node === 'object') {
        for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
          if (/tag/i.test(k) && (typeof v === 'string' || Array.isArray(v))) {
            tagRefs.push({ path, field: k, value: JSON.stringify(v).slice(0, 200) });
          }
          scan(v, `${path}.${k}`);
        }
      }
    };
    scan(triggers, 'triggers');

    // triggers key present AND non-empty → scope is exposed for this workflow.
    // triggers key absent or empty → NOT proof of absence. Live evidence
    // (2026-07-23, APRTAX): workflow documents carry `triggersFilePath` and
    // `isTriggerBucketMigrated` — trigger definitions were migrated to a
    // separate storage object for which the API returns no signed URL, so
    // trigger configuration is not retrievable through this endpoint.
    const triggersFilePathPresent = typeof raw.triggersFilePath === 'string' && raw.triggersFilePath.length > 0;
    const bucketMigrated =
      typeof raw.isTriggerBucketMigrated === 'boolean' ? (raw.isTriggerBucketMigrated as boolean) : null;
    const exposed = triggersKeyPresent && triggers.length > 0;
    return {
      ...base,
      workflow_name: typeof raw.name === 'string' ? (raw.name as string) : undefined,
      status: String(raw.status ?? 'UNKNOWN').toUpperCase(),
      trigger_scope_exposed: exposed,
      triggers_key_present: triggersKeyPresent,
      trigger_count: triggers.length,
      tag_references: tagRefs,
      raw_top_level_keys: keys,
      trigger_storage: {
        triggers_file_path_present: triggersFilePathPresent,
        trigger_bucket_migrated: bucketMigrated,
        note: triggersFilePathPresent
          ? 'trigger definitions are stored in a separate storage object (triggersFilePath); the API response includes no signed URL for it'
          : 'no triggersFilePath key observed'
      },
      evidence_status: exposed ? 'PASS' : 'BLOCKED_MANUAL_UI_REQUIRED',
      blocked_reason: exposed
        ? undefined
        : 'endpoint did not return trigger definitions; empty/absent triggers is not proof of absence — manual UI verification required'
    };
  }
}
