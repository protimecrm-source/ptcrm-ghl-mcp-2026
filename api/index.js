// ChatGPT-compliant MCP Server for GoHighLevel
// Real GHL API integration: contact search, tag management, conversation messages

const https = require('https');

const MCP_PROTOCOL_VERSION = "2024-11-05";
const SERVER_INFO = { name: "ghl-mcp-server", version: "1.0.0" };

const GHL_BASE = 'services.leadconnectorhq.com';
const GHL_VER  = '2021-07-28';
const GHL_CONV_VER = '2021-04-15'; // Conversations API uses a different version

// ─── Tool definitions ───────────────────────────────────────

const TOOLS = [
  {
    name: "search",
    description: "Search for information in GoHighLevel CRM system",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search query for GoHighLevel data" }
      },
      required: ["query"]
    }
  },
  {
    name: "retrieve",
    description: "Retrieve specific data from GoHighLevel. For type 'conversation', pass either a conversation ID or a contact ID — the server will resolve the contact's conversation automatically.",
    inputSchema: {
      type: "object",
      properties: {
        id:   { type: "string", description: "ID of the item to retrieve (contact ID, conversation ID, or blog post ID)" },
        type: { type: "string", enum: ["contact", "conversation", "blog"], description: "Type of item to retrieve" }
      },
      required: ["id", "type"]
    }
  },
  {
    name: "add_contact_tags",
    description: "Add one or more tags to a GHL contact",
    inputSchema: {
      type: "object",
      properties: {
        contactId: { type: "string", description: "GHL contact ID" },
        tags:      { type: "array",  items: { type: "string" }, description: "Tags to add" }
      },
      required: ["contactId", "tags"]
    }
  },
  {
    name: "remove_contact_tags",
    description: "Remove one or more tags from a GHL contact",
    inputSchema: {
      type: "object",
      properties: {
        contactId: { type: "string", description: "GHL contact ID" },
        tags:      { type: "array",  items: { type: "string" }, description: "Tags to remove" }
      },
      required: ["contactId", "tags"]
    }
  }
];

// ─── GHL HTTP helper ────────────────────────────────────────

function ghlReq(method, path, body, token, version) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const headers = {
      'Authorization': `Bearer ${token}`,
      'Version': version || GHL_VER,
      'Content-Type': 'application/json',
    };
    if (payload) headers['Content-Length'] = Buffer.byteLength(payload);

    const req = https.request({ hostname: GHL_BASE, path, method, headers }, res => {
      let raw = '';
      res.on('data', chunk => { raw += chunk; });
      res.on('end', () => {
        try   { resolve({ status: res.statusCode, body: JSON.parse(raw) }); }
        catch { resolve({ status: res.statusCode, body: raw }); }
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

// ─── HTML stripping ─────────────────────────────────────────

function stripHtml(str) {
  if (!str || typeof str !== 'string') return str;
  return str
    .replace(/<br\s*\/?>/gi, '\n')   // convert <br> to newline
    .replace(/<[^>]+>/g, '')          // strip remaining tags
    .trim();
}

// ─── Tool handlers ──────────────────────────────────────────

async function handleSearch(args) {
  const token      = process.env.GHL_API_KEY;
  const locationId = process.env.GHL_LOCATION_ID;

  if (!token || !locationId) {
    return [{ type: 'text', text: 'Server error: GHL credentials not configured' }];
  }

  const res = await ghlReq('POST', '/contacts/search', { locationId, query: args.query, limit: 10 }, token);

  if (res.status >= 400) {
    return [{ type: 'text', text: `GHL API error ${res.status}: ${JSON.stringify(res.body)}` }];
  }

  const contacts = (res.body.contacts || []).map(c => ({
    id:    c.id,
    name:  c.fullName || `${c.firstName || ''} ${c.lastName || ''}`.trim(),
    phone: c.phone,
    email: c.email,
  }));

  return [{ type: 'text', text: JSON.stringify({ contacts }) }];
}

async function handleRetrieve(args) {
  const token      = process.env.GHL_API_KEY;
  const locationId = process.env.GHL_LOCATION_ID;

  if (!token || !locationId) {
    return [{ type: 'text', text: 'Server error: GHL credentials not configured' }];
  }

  // ── Contact ──
  if (args.type === 'contact') {
    const res = await ghlReq('GET', `/contacts/${args.id}`, null, token);
    if (res.status >= 400) {
      return [{ type: 'text', text: `GHL API error ${res.status}: ${JSON.stringify(res.body)}` }];
    }
    const contact = res.body.contact || res.body;
    return [{ type: 'text', text: `GoHighLevel contact (ID: ${args.id}):\n\n${JSON.stringify({ contact, traceId: res.body.traceId }, null, 2)}` }];
  }

  // ── Conversation — accept contact ID or conversation ID ──
  if (args.type === 'conversation') {
    let conversationId = args.id;

    // Try to look up conversation by contact ID first
    const searchRes = await ghlReq(
      'GET',
      `/conversations/search?locationId=${encodeURIComponent(locationId)}&contactId=${encodeURIComponent(args.id)}&limit=1`,
      null, token, GHL_CONV_VER
    );

    if (searchRes.status < 400 && Array.isArray(searchRes.body.conversations) && searchRes.body.conversations.length > 0) {
      conversationId = searchRes.body.conversations[0].id;
    }

    // Fetch messages
    const msgRes = await ghlReq(
      'GET',
      `/conversations/${conversationId}/messages?limit=20`,
      null, token, GHL_CONV_VER
    );

    if (msgRes.status >= 400) {
      return [{ type: 'text', text: `GHL API error ${msgRes.status}: ${JSON.stringify(msgRes.body)}` }];
    }

    const messages = (msgRes.body.messages || []).map(m => ({
      ...m,
      body: stripHtml(m.body),
    }));

    return [{
      type: 'text',
      text: JSON.stringify({ conversationId, messages, source: 'GHL Conversations API' }, null, 2)
    }];
  }

  // ── Blog ──
  if (args.type === 'blog') {
    const res = await ghlReq('GET', `/blogs/posts/${args.id}`, null, token);
    if (res.status >= 400) {
      return [{ type: 'text', text: `GHL API error ${res.status}: ${JSON.stringify(res.body)}` }];
    }
    return [{ type: 'text', text: JSON.stringify(res.body, null, 2) }];
  }

  return [{ type: 'text', text: `Unknown type: ${args.type}` }];
}

async function handleAddContactTags(args) {
  const token = process.env.GHL_API_KEY;
  if (!token) return [{ type: 'text', text: 'Server error: GHL credentials not configured' }];

  const res = await ghlReq('POST', `/contacts/${args.contactId}/tags`, { tags: args.tags }, token);
  if (res.status >= 400) {
    return [{ type: 'text', text: `GHL API error ${res.status}: ${JSON.stringify(res.body)}` }];
  }
  return [{ type: 'text', text: JSON.stringify({ success: true, contactId: args.contactId, tags: res.body.tags || args.tags }) }];
}

async function handleRemoveContactTags(args) {
  const token = process.env.GHL_API_KEY;
  if (!token) return [{ type: 'text', text: 'Server error: GHL credentials not configured' }];

  // DELETE with a JSON body — send payload as request body
  const payload = JSON.stringify({ tags: args.tags });
  const headers = {
    'Authorization': `Bearer ${token}`,
    'Version': GHL_VER,
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(payload),
  };

  const res = await new Promise((resolve, reject) => {
    const req = https.request({
      hostname: GHL_BASE,
      path: `/contacts/${args.contactId}/tags`,
      method: 'DELETE',
      headers,
    }, r => {
      let raw = '';
      r.on('data', c => { raw += c; });
      r.on('end', () => {
        try   { resolve({ status: r.statusCode, body: JSON.parse(raw) }); }
        catch { resolve({ status: r.statusCode, body: raw }); }
      });
    });
    req.on('error', reject);
    req.write(payload);
    req.end();
  });

  if (res.status >= 400) {
    return [{ type: 'text', text: `GHL API error ${res.status}: ${JSON.stringify(res.body)}` }];
  }
  return [{ type: 'text', text: JSON.stringify({ success: true, contactId: args.contactId, removedTags: args.tags }) }];
}

// ─── JSON-RPC helpers ───────────────────────────────────────

function log(msg, data) {
  const ts = new Date().toISOString();
  console.log(`[${ts}] [MCP] ${msg}${data ? ': ' + JSON.stringify(data) : ''}`);
}

function jsonRpc(id, result, error) {
  const r = { jsonrpc: '2.0', id };
  if (error) r.error = error; else r.result = result;
  return r;
}

function handleInitialize(req) {
  return jsonRpc(req.id, {
    protocolVersion: MCP_PROTOCOL_VERSION,
    capabilities: { tools: {} },
    serverInfo: SERVER_INFO,
  });
}

function handleToolsList(req) {
  return jsonRpc(req.id, { tools: TOOLS });
}

async function handleToolsCall(req) {
  const { name, arguments: args } = req.params;
  log('tool call', { tool: name });

  let content;
  try {
    if      (name === 'search')              content = await handleSearch(args);
    else if (name === 'retrieve')            content = await handleRetrieve(args);
    else if (name === 'add_contact_tags')    content = await handleAddContactTags(args);
    else if (name === 'remove_contact_tags') content = await handleRemoveContactTags(args);
    else {
      return jsonRpc(req.id, null, { code: -32601, message: `Method not found: ${name}` });
    }
  } catch (err) {
    return jsonRpc(req.id, null, { code: -32603, message: `Tool error: ${err.message}` });
  }

  return jsonRpc(req.id, { content });
}

async function processMessage(msg) {
  if (msg.jsonrpc !== '2.0') {
    return jsonRpc(msg.id, null, { code: -32600, message: "Invalid Request: jsonrpc must be '2.0'" });
  }
  switch (msg.method) {
    case 'initialize':  return handleInitialize(msg);
    case 'tools/list':  return handleToolsList(msg);
    case 'tools/call':  return handleToolsCall(msg);   // async
    case 'ping':        return jsonRpc(msg.id, {});
    default:            return jsonRpc(msg.id, null, { code: -32601, message: `Method not found: ${msg.method}` });
  }
}

// ─── CORS ───────────────────────────────────────────────────

function setCORS(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept, Authorization');
  res.setHeader('Access-Control-Max-Age', '86400');
}

function sendSSE(res, data) {
  try {
    res.write(`data: ${typeof data === 'string' ? data : JSON.stringify(data)}\n\n`);
  } catch {}
}

// ─── Main handler ────────────────────────────────────────────

module.exports = async (req, res) => {
  log(`${req.method} ${req.url}`);
  setCORS(res);

  if (req.method === 'OPTIONS') { res.status(200).end(); return; }

  if (req.url === '/health' || req.url === '/') {
    res.status(200).json({
      status: 'healthy', server: SERVER_INFO.name, version: SERVER_INFO.version,
      protocol: MCP_PROTOCOL_VERSION, timestamp: new Date().toISOString(),
      tools: TOOLS.map(t => t.name), endpoint: '/sse',
    });
    return;
  }

  if (req.url?.includes('favicon')) { res.status(404).end(); return; }

  if (req.url === '/sse') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });

    // GET — SSE connection setup
    if (req.method === 'GET') {
      sendSSE(res, { jsonrpc: '2.0', method: 'notification/initialized', params: {} });
      setTimeout(() => sendSSE(res, { jsonrpc: '2.0', method: 'notification/tools/list_changed', params: {} }), 100);

      const heartbeat = setInterval(() => { res.write(': heartbeat\n\n'); }, 25000);
      req.on('close', () => clearInterval(heartbeat));
      req.on('error', () => clearInterval(heartbeat));
      setTimeout(() => { clearInterval(heartbeat); res.end(); }, 50000);
      return;
    }

    // POST — JSON-RPC message
    if (req.method === 'POST') {
      let body = '';
      req.on('data', chunk => { body += chunk.toString(); });
      req.on('end', async () => {
        try {
          const msg = JSON.parse(body);
          const response = await processMessage(msg);
          sendSSE(res, response);
          setTimeout(() => res.end(), 100);
        } catch (err) {
          sendSSE(res, jsonRpc(null, null, { code: -32700, message: 'Parse error' }));
          res.end();
        }
      });
      return;
    }
  }

  res.status(404).json({ error: 'Not found' });
};
