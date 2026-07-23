# APRTAX Tag Search Read-Only Route v1

Read-only MCP evidence route for exact-tag contact counts, built for the APRTAX
Tag Migration Wave 1 preflight (Gate 1) plus workflow trigger-scope evidence
(Gates 2–3 investigation). Development and testing were READ-ONLY throughout:
no tag, contact, DND, workflow, messaging, or Voice AI change was made.

## New MCP tools

### `search_contacts_by_tag` (read-only)

Counts contacts carrying an EXACT tag. Never falls back to free-text search.

Inputs: `location_id` (must match the credential's configured location),
`tag_id` (governs; resolved to the registry name), optional `tag_name`
(cross-checked against the registry), `page_size` (1–500, default 100).

Behavior:
1. Resolves tag identity via `GET /locations/{locationId}/tags/{tagId}`.
   A missing tag, or a `tag_name` that does not match the registry name,
   yields `BLOCKED_AMBIGUOUS_MATCH`.
2. Counts via `POST /contacts/search` with the **official array filter
   format**: `filters: [{ field: 'tags', operator: 'eq', value: <exact name> }]`,
   paginating with each page's last-contact `searchAfter` cursor until the
   aggregated count equals the API-reported total.
3. Verifies every returned contact actually carries the exact tag
   (case-insensitive full-string match); any mismatch blocks the result.
4. Returns sanitized evidence only: counts, pagination metadata, tag identity,
   timestamps, status. Never contact IDs, names, emails, phones, or any PII.

Statuses: `PASS`, `BLOCKED_ROUTE_UNAVAILABLE`, `BLOCKED_SCOPE`, `BLOCKED_AUTH`,
`BLOCKED_PAGINATION`, `BLOCKED_AMBIGUOUS_MATCH`, `BLOCKED_API_ERROR`.
Retries: max 3, exponential backoff, only on 429/5xx.

### `get_workflow_trigger_evidence` (read-only)

Reports whether a workflow read exposes trigger configuration.
`triggers` absent/empty is **never** treated as proof of absence.

## Key findings (live-verified 2026-07-23, location 297FnIzfzd5yJQH5qCyY)

1. **The legacy `searchContacts` client filter format is invalid.** The client
   sent `filters` as an object (`{ tags: [...] }`); the live API rejects it
   (`400: value?.map is not a function`, surfaced as 500). The official format
   is an **array** of `{field, operator, value}` objects. The new tool uses the
   official format via `makeRequest`; the legacy method was left untouched.
2. **Exact tag filtering works and discriminates.** Live: `dnc-stop` → 14,
   `compliance-optout` → 10 (both matching the v1 audit's full-scan counts);
   non-registry text `follow` / `warmly` → 0 (no substring matching).
3. **Pagination is real and complete.** `dnc-stop` with `page_size` 5 required
   3 pages, no overlap between pages, aggregate equals API total (14).
4. **Wave 1 Gate 1 fresh counts (all PASS):**

   | Tag | Tag ID | Fresh count | Pages | Timestamp (UTC) |
   |---|---|---:|---:|---|
   | `follow up` | `lLV9c8oIndZQQu1xEmA7` | 0 | 1 | 2026-07-23T13:05:23.152Z |
   | `follow-up` | `HzhomqlOw6DZWJBGK986` | 0 | 1 | 2026-07-23T13:05:23.423Z |
   | `warm` | `W3uHWS6hFyEKh4l4s3bz` | 0 | 1 | 2026-07-23T13:05:23.705Z |
   | `warm lead` | `1velQ1GfyhEDyMCspOrn` | 0 | 1 | 2026-07-23T13:05:24.201Z |

   These are Gate 1 evidence ONLY. They do not authorize migration and do not
   mark Wave 1 as PASS — Gates 2–7 must be completed in a new versioned
   APRTAX preflight revision.

5. **Workflow trigger scope: BLOCKED_MANUAL_UI_REQUIRED (root cause found).**
   Workflow documents from `GET backend.leadconnectorhq.com/workflow/{loc}/{id}`
   contain **no `triggers` key at all**. They carry `triggersFilePath`
   (a storage-object path) and `isTriggerBucketMigrated: true`: trigger
   definitions were migrated into a separate storage object, and the API
   response includes a signed URL only for the workflowData file (`fileUrl`),
   not for the triggers file. Direct storage-API access to the bucket is
   rejected (400). A separate list probe (`type=trigger`) returns 0 rows.
   Conclusion: trigger and trigger-filter data is not retrievable read-only
   with the available credentials; Gate 2/3 trigger inspection requires manual
   UI verification (or a future credential/endpoint that returns the triggers
   file's signed URL).

## Negative controls (live)

| Control | Result |
|---|---|
| Invalid tag ID | `BLOCKED_API_ERROR` (registry lookup failed; GHL returns HTTP 500 for malformed tag IDs) — no count produced |
| Valid name + wrong tag ID | `BLOCKED_AMBIGUOUS_MATCH` (registry name mismatch reported) |
| Similar text `follow`, `warmly` | Not in registry; exact filter total 0 — no substring matching |
| Page size < total (`dnc-stop`, 5 < 14) | `PASS` with 3 pages, aggregate 14 = API total |
| Missing location ID | `BLOCKED_SCOPE` (no API call made) |
| Wrong location ID | `BLOCKED_SCOPE` (no API call made) |
| Expired/insufficient credential | Mocked unit tests only: 401 → `BLOCKED_AUTH`, 403 → `BLOCKED_SCOPE` |

## Tests

- `tests/APRTAX-tag-search-readonly-v1.test.ts` — 18 unit tests, all mocked
  (no live traffic): exact filtering, no free-text substitution, pagination
  completion and aggregation, PII sanitization, error classification,
  invalid-identity blocking, no-write verification, trigger-evidence rules.
- `tests/APRTAX-tag-search-readonly-v1.live.ts` — gated live evidence runner
  (`RUN_LIVE=1`); skipped in normal `npm test`. Reads credentials at runtime
  from the local MCP configuration; stores and prints no secrets and no PII.

## Privacy

The tool processes contact records in memory to count and verify exact-tag
membership; returned evidence contains only aggregate counts, pagination
metadata, tag metadata, status, and timestamps. `contact_ids_included: false`
and `pii_included: false` are asserted in every response and covered by tests.

## Authentication and scopes

- Contact search + tag registry: location-scoped bearer key from the MCP
  server environment (`GHL_API_KEY`, Version `2021-07-28`). Read-only calls
  only (`GET` + search `POST`). Cross-location queries are refused client-side.
- Workflow read: internal API with Firebase token refresh (read `GET` only).
- No secrets are committed in this change; none appear in test output.
- ⚠️ Pre-existing repository issue (not introduced here): both git remote URLs
  embed a GitHub PAT in `.git/config`. Rotate that token and switch to a
  credential helper.

## Deployment note

`dist/` was intentionally NOT rebuilt in this change: the connected MCP server
runs from `dist/`, and rebuilding on a development branch would alter the
running server's behavior at next restart. To ship these tools, merge and run
`npm run build` on the deployment branch, then restart the MCP server.

## Rollback

Revert this commit or delete branch `fix/aprtax-tag-search-readonly-v1`.
No platform state was changed; nothing to roll back on the GHL side.
