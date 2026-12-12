// Standalone Cloudflare module. No bindings, accounts, analytics or form data.
const origin = 'https://carlosmezquita.dev';
const api = '/api/portfolio';
const card = '/.well-known/mcp/server-card.json';
const skills = '/.well-known/agent-skills';
const skillPath = skills + '/explore-portfolio/SKILL.md';
const links = [
  '</.well-known/api-catalog>; rel="api-catalog"; type="application/linkset+json"',
  '</.well-known/ai-catalog.json>; rel="ai-catalog"; type="application/json"',
  '<' + api + '/docs>; rel="service-doc"; type="text/markdown"',
  '<' + api + '/openapi.json>; rel="service-desc"; type="application/vnd.oai.openapi+json"',
].join(', ');

const projects = [
  ['Surfay', 'Hourly surf forecasts for individual breaks in Galicia.', '/projects/surfay/'],
  ['Urbot', 'Internal planning rule checks and evidence review.', '/#urbot'],
  ['CadeiraAI', 'Phone reservation prototype for restaurants.', '/projects/cadeira/'],
  ['Snoojote', 'Discord moderation, support tickets and role shop.', '/projects/snoojote/'],
].map(([name, summary, path]) => ({ name, summary, url: origin + path }));

const info = { title: 'Carlos Mezquita — public projects', version: '1.0.0' };
const serverInfo = { name: 'carlos-mezquita-portfolio', version: info.version };
const capabilities = { tools: { listChanged: false } };
const tool = {
  name: 'list_portfolio_projects',
  description: 'List featured projects with summaries and public links.',
  annotations: { readOnlyHint: true },
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
};
const skillDescription = 'Find and compare Carlos Mezquita’s public software projects.';
const skill = `---
name: explore-portfolio
description: ${skillDescription}
---

# Explore the portfolio

GET ${origin}${api}/projects or call list_portfolio_projects with {} at ${origin}/mcp.
Match the requested topic to each summary. Follow the returned public links for
implementation details and cite them with the project names. Distinguish prototypes
from deployed work. If details are missing, say so. No authentication is needed.
`;

async function skillIndex() {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(skill));
  const hex = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
  return {
    $schema: 'https://schemas.agentskills.io/discovery/0.2.0/schema.json',
    skills: [{ name: 'explore-portfolio', type: 'skill-md', description: skillDescription,
      url: origin + skillPath, digest: 'sha256:' + hex }],
  };
}

function entry(id, displayName, type, path, representativeQueries) {
  return { identifier: 'urn:air:carlosmezquita.dev:' + id, displayName, type,
    url: origin + path, representativeQueries };
}
const manifest = {
  specVersion: '1.0',
  host: { displayName: 'Carlos Mezquita', identifier: origin },
  entries: [
    entry('server:portfolio', 'Portfolio MCP', 'application/mcp-server-card+json', card,
      ['Which projects has Carlos built?', 'List projects about AI using MCP.']),
    entry('api:projects', info.title, 'application/vnd.oai.openapi+json', api + '/openapi.json',
      ['How can I retrieve project summaries as JSON?', 'Where is the project API documented?']),
    entry('skill:explore-portfolio', 'Explore the portfolio', 'text/markdown', skillPath,
      ['Compare the featured projects.', 'Find the surf forecasting case study.']),
  ],
};

function operation(operationId, description, schema) {
  return { get: { operationId, responses: { 200: { description,
    content: { 'application/json': { schema } } } } } };
}
const spec = {
  openapi: '3.1.0', info, servers: [{ url: origin + api }],
  paths: {
    '/projects': operation('listProjects', 'Featured projects', { type: 'array', items: {
      type: 'object', required: ['name', 'summary', 'url'], properties: {
        name: { type: 'string' }, summary: { type: 'string' }, url: { type: 'string', format: 'uri' },
      },
    } }),
    '/health': operation('health', 'API availability', { type: 'object', required: ['status'],
      properties: { status: { const: 'ok' } } }),
  },
};
const catalog = { linkset: [{
  anchor: origin + api,
  'service-desc': [{ href: origin + api + '/openapi.json', type: 'application/vnd.oai.openapi+json' }],
  'service-doc': [{ href: origin + api + '/docs', type: 'text/markdown' }],
  status: [{ href: origin + api + '/health', type: 'application/json' }],
}] };
const docs = `# Public portfolio API

No credentials required. All operations are read-only.

- [GET /projects](${origin}${api}/projects) returns a JSON array of projects with name, summary and url.
- [GET /health](${origin}${api}/health) returns {"status":"ok"} when this API is running.

[OpenAPI schema](${origin}${api}/openapi.json)
`;
const resources = new Map([
  [api, [docs, 'text/markdown; charset=utf-8']],
  [api + '/docs', [docs, 'text/markdown; charset=utf-8']],
  [api + '/projects', [projects]],
  [api + '/health', [{ status: 'ok' }]],
  [api + '/openapi.json', [spec, 'application/vnd.oai.openapi+json']],
  ['/.well-known/api-catalog', [catalog, 'application/linkset+json']],
  ['/.well-known/ai-catalog.json', [manifest]],
  [card, [{ serverInfo, capabilities, transport: { type: 'streamable-http', endpoint: origin + '/mcp' } }]],
  [skills + '/index.json', [skillIndex]],
  [skillPath, [skill, 'text/markdown; charset=utf-8']],
]);

// Stateless Streamable HTTP, no sessions, writes, arbitrary URLs or persistent logs.
async function mcp(request) {
  const headers = { 'Cache-Control': 'no-store', Allow: 'POST' };
  const reject = status => new Response(null, { status, headers });
  if (request.method !== 'POST') return reject(405);
  if (request.headers.has('Origin') && request.headers.get('Origin') !== origin) return reject(403);
  if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json') return reject(415);
  if (Number(request.headers.get('Content-Length')) > 16384) return reject(413);
  let id = null;
  const reply = (data, status = 200) => Response.json({ jsonrpc: '2.0', id, ...data }, { status, headers });
  const error = (code, message, status) => reply({ error: { code, message } }, status);
  let msg;
  try {
    const reader = request.body.getReader();
    const buffer = new Uint8Array(16384);
    let offset = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (offset + value.length > buffer.length) { reader.cancel(); return reject(413); }
      buffer.set(value, offset);
      offset += value.length;
    }
    msg = JSON.parse(new TextDecoder().decode(buffer.subarray(0, offset)));
  } catch { return error(-32700, 'Parse error', 400); }
  if (msg?.jsonrpc !== '2.0' || typeof msg.method !== 'string' ||
      (msg.id !== undefined && !['string', 'number'].includes(typeof msg.id))) {
    return error(-32600, 'Invalid request', 400);
  }
  if (msg.id === undefined) return reject(202);
  id = msg.id;
  switch (msg.method) {
    case 'initialize': {
      const versions = ['2025-11-25', '2025-06-18', '2025-03-26'];
      const version = msg.params?.protocolVersion;
      return reply({ result: { protocolVersion: versions.includes(version) ? version : versions[0],
        serverInfo, capabilities } });
    }
    case 'ping': return reply({ result: {} });
    case 'tools/list': return reply({ result: { tools: [tool] } });
    case 'tools/call': {
      const args = msg.params?.arguments ?? {};
      if (msg.params?.name !== tool.name || typeof args !== 'object' || Array.isArray(args) ||
          Object.keys(args).length) return error(-32602, 'Invalid tool or arguments');
      return reply({ result: { content: [{ type: 'text', text: JSON.stringify(projects) }] } });
    }
    default: return error(-32601, 'Method not found');
  }
}

export function wantsMarkdown(accept = '') {
  const quality = type => Math.max(0, ...accept.toLowerCase().split(',').map(part => {
    const [media, ...params] = part.trim().split(';');
    if (media.trim() !== type) return 0;
    const q = Number(params.find(p => /^\s*q\s*=/.test(p))?.split('=')[1] ?? 1);
    return q >= 0 && q <= 1 ? q : 0;
  }));
  return quality('text/markdown') > 0 && quality('text/markdown') >= quality('text/html');
}

// Convert the published page, never the visitor's live DOM or input values.
async function markdown(response, url) {
  url.search = '';
  const rewrite = new HTMLRewriter();
  for (const selector of ['head', 'script', 'style', 'svg', 'form', 'button', 'noscript', '[hidden]', '[aria-hidden="true"]']) {
    rewrite.on(selector, { element(el) { el.remove(); } });
  }
  for (const tag of ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'li', 'br', 'pre', 'a', 'strong', 'code']) {
    rewrite.on(tag, { element(el) {
      let before = '\n\n', after = '\n\n';
      if (tag.startsWith('h')) before += '#'.repeat(Number(tag[1])) + ' ';
      if (tag === 'br') { before = ' '; after = ''; }
      if (tag === 'li') { before = '\n- '; after = '\n'; }
      if (tag === 'strong') before = after = '**';
      if (tag === 'code') before = after = '`';
      if (tag === 'pre') before = after = '\n```\n';
      if (tag === 'a') {
        const href = el.getAttribute('href');
        if (!href) return;
        const target = new URL(href, url);
        if (!['https:', 'mailto:'].includes(target.protocol)) return;
        before = '[';
        after = '](' + target.href + ') ';
      }
      el.before(before);
      el.after(after);
    } });
  }
  const body = await rewrite.transform(response).text();
  return formatMarkdown(body);
}

export function formatMarkdown(body) {
  const text = body.replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ');
  // HTML indentation becomes code in Markdown. Keep whitespace only inside fences.
  return text.split('```').map((part, index) => {
    if (index % 2) return part.replace(/^\n`([\s\S]*)`\n$/, '\n$1\n');
    return part.replace(/^[ \t]+|[ \t]+$/gm, '').replace(/ +\]\(/g, '](')
      .replace(/\n{3,}/g, '\n\n');
  }).join('```').trim() + '\n';
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path === '/mcp') return mcp(request);
    const head = request.method === 'HEAD';
    if (resources.has(path)) {
      if (!head && request.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
      const [value, type = 'application/json'] = resources.get(path);
      const data = typeof value === 'function' ? await value() : value;
      return new Response(head ? null : typeof data === 'string' ? data : JSON.stringify(data), {
        headers: { 'Content-Type': type, 'Access-Control-Allow-Origin': '*',
          'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-cache' },
      });
    }
    if ((!head && request.method !== 'GET') || !/(\/|\.html)$/.test(path)) return fetch(request);
    const convert = wantsMarkdown(request.headers.get('Accept') || '');
    let upstream = request;
    if (convert) {
      const headers = new Headers(request.headers);
      headers.set('Accept', 'text/html');
      for (const name of ['If-None-Match', 'If-Modified-Since', 'Range']) headers.delete(name);
      upstream = new Request(request, { headers });
    }
    const response = await fetch(upstream);
    if (!response.headers.get('Content-Type')?.startsWith('text/html') || response.status !== 200) return response;
    const headers = new Headers(response.headers);
    headers.append('Vary', 'Accept');
    if (path === '/' || path === '/index.html') headers.append('Link', links);
    if (!convert) return new Response(response.body, { status: response.status, headers });
    const body = head ? null : await markdown(response, url);
    for (const name of ['Content-Length', 'Content-Encoding', 'ETag', 'Last-Modified', 'Accept-Ranges', 'Content-Range']) {
      headers.delete(name);
    }
    headers.set('Content-Type', 'text/markdown; charset=utf-8');
    headers.set('Cache-Control', 'no-store');
    if (body) headers.set('x-markdown-tokens', String(Math.ceil(body.length / 4)));
    return new Response(body, { headers });
  },
};
