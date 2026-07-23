/**
 * APRTAX Tag Search Read-Only Route v1 — LIVE evidence runner (READ-ONLY)
 *
 * Runs the search_contacts_by_tag and get_workflow_trigger_evidence tools
 * against the live APRTAX location for the four Wave 1 tags plus negative
 * controls, and prints sanitized evidence JSON only.
 *
 * Credentials are read at runtime from the local Claude MCP configuration
 * (~/.claude.json → mcpServers["ghl-mcp-aprtax"].env). No secrets are stored
 * in this file and none are printed.
 *
 * Every call made here is a GET or a search POST. Nothing is written.
 *
 * Run: RUN_LIVE=1 npx jest --testMatch "**[/]*.live.ts" tests/APRTAX-tag-search-readonly-v1.live.ts
 */

import { readFileSync } from 'fs';
import { resolve } from 'path';
import { homedir } from 'os';
import { GHLApiClient } from '../src/clients/ghl-api-client.js';
import { TagEvidenceTools } from '../src/tools/tag-evidence-tools.js';

function loadEnvFromMcpConfig(): void {
  const cfgPath = resolve(homedir(), '.claude.json');
  const cfg = JSON.parse(readFileSync(cfgPath, 'utf8'));
  const server = cfg?.mcpServers?.['ghl-mcp-aprtax'];
  if (!server?.env) throw new Error('ghl-mcp-aprtax env not found in ~/.claude.json');
  for (const [k, v] of Object.entries(server.env as Record<string, string>)) {
    if (!process.env[k]) process.env[k] = v;
  }
}

async function main(): Promise<void> {
  loadEnvFromMcpConfig();

  const locationId = process.env.GHL_LOCATION_ID || '';
  const client = new GHLApiClient({
    accessToken: process.env.GHL_API_KEY || '',
    baseUrl: process.env.GHL_BASE_URL || 'https://services.leadconnectorhq.com',
    version: process.env.GHL_API_VERSION || '2021-07-28',
    locationId
  });
  const tools = new TagEvidenceTools(client);

  const out: Record<string, unknown> = {};

  // ── Wave 1 exact tag counts ──────────────────────────────
  const WAVE1 = [
    { tag_id: 'lLV9c8oIndZQQu1xEmA7', tag_name: 'follow up' },
    { tag_id: 'HzhomqlOw6DZWJBGK986', tag_name: 'follow-up' },
    { tag_id: 'W3uHWS6hFyEKh4l4s3bz', tag_name: 'warm' },
    { tag_id: '1velQ1GfyhEDyMCspOrn', tag_name: 'warm lead' }
  ];
  const wave1: unknown[] = [];
  for (const t of WAVE1) {
    wave1.push(
      await tools.searchContactsByTag({
        location_id: locationId,
        tag_id: t.tag_id,
        tag_name: t.tag_name,
        page_size: 100
      })
    );
  }
  out.wave1 = wave1;

  // ── Negative controls ────────────────────────────────────
  out.control_invalid_tag_id = await tools.searchContactsByTag({
    location_id: locationId,
    tag_id: 'zzz-not-a-real-tag-id'
  });
  out.control_name_id_mismatch = await tools.searchContactsByTag({
    location_id: locationId,
    tag_id: 'W3uHWS6hFyEKh4l4s3bz', // warm
    tag_name: 'follow up'
  });
  out.control_missing_location = await tools.searchContactsByTag({ location_id: '', tag_id: WAVE1[0].tag_id });
  out.control_wrong_location = await tools.searchContactsByTag({
    location_id: 'WrongLocation000000',
    tag_id: WAVE1[0].tag_id
  });

  // Similar-text non-match: confirm 'follow' / 'warmly' are not registry tags,
  // then prove the tag filter does not substring-match them.
  const tagsResp = await client.getLocationTags(locationId);
  const registryNames = new Set(
    ((tagsResp.data as any)?.tags ?? []).map((t: any) => String(t.name).trim().toLowerCase())
  );
  const similar: Record<string, unknown> = {};
  for (const text of ['follow', 'warmly']) {
    const inRegistry = registryNames.has(text);
    let filterTotal: number | string = 'n/a';
    if (!inRegistry) {
      const resp = await client.makeRequest<{ total?: number }>('POST', '/contacts/search', {
        locationId,
        pageLimit: 1,
        filters: [{ field: 'tags', operator: 'eq', value: text }]
      });
      filterTotal = resp.success ? (resp.data?.total ?? 'missing') : 'error';
    }
    similar[text] = { in_registry: inRegistry, tag_filter_total: filterTotal };
  }
  out.control_similar_text = similar;
  out.registry_tag_count = registryNames.size;

  // Pagination proof on a safe non-Wave-1 tag with known multi-contact count:
  // dnc-stop (14 contacts per v1 audit). page_size 5 forces multiple pages.
  const dncStop = ((tagsResp.data as any)?.tags ?? []).find(
    (t: any) => String(t.name).trim().toLowerCase() === 'dnc-stop'
  );
  out.pagination_proof_dnc_stop = dncStop
    ? await tools.searchContactsByTag({
        location_id: locationId,
        tag_id: String(dncStop.id),
        tag_name: 'dnc-stop',
        page_size: 5
      })
    : 'dnc-stop not found in registry';

  // ── Workflow trigger-scope evidence (read-only) ──────────
  out.trigger_published_dnc_suppression = await tools.getWorkflowTriggerEvidence({
    workflow_id: '04f99eb5-7dd1-43c7-b689-91d3456d5a88'
  });
  out.trigger_draft_message_router = await tools.getWorkflowTriggerEvidence({
    workflow_id: '1413c2ed-2702-433f-803f-a15baff30139'
  });

  // Probe: does the internal workflow list endpoint expose a trigger type?
  try {
    const wfClient: any = (tools as any).workflowClient;
    const probe = await wfClient.request(
      'GET',
      `/${locationId}/list?type=trigger&limit=5&offset=0&sortBy=name&sortOrder=asc`
    );
    const rows = probe?.data?.rows;
    out.trigger_list_probe = {
      http_status: probe?.status,
      total: probe?.data?.total ?? null,
      row_count: Array.isArray(rows) ? rows.length : null,
      row_keys: Array.isArray(rows) && rows[0] ? Object.keys(rows[0]) : []
    };
  } catch (err: any) {
    out.trigger_list_probe = { error: String(err?.message || err).slice(0, 300) };
  }

  console.log('=== APRTAX WAVE1 LIVE EVIDENCE (SANITIZED) ===');
  console.log(JSON.stringify(out, null, 2));
}

// Executed via jest (ts-jest maps .js imports to .ts). Gated behind RUN_LIVE=1
// so it never runs as part of the normal unit test suite.
const liveTest = process.env.RUN_LIVE === '1' ? test : test.skip;
liveTest('APRTAX Wave 1 live read-only evidence', async () => {
  await main();
}, 300000);
