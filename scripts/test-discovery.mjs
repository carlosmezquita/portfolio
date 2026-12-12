import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import worker, { formatMarkdown, wantsMarkdown } from './discovery.mjs';

const origin = 'https://carlosmezquita.dev';
const get = (path, init) => worker.fetch(new Request(new URL(path, origin), init));

test('catalog, ARD, schema and skill link to real public resources', async () => {
  const catalog = await get('/.well-known/api-catalog');
  assert.equal(catalog.headers.get('content-type'), 'application/linkset+json');
  const [api] = (await catalog.json()).linkset;
  for (const rel of ['service-desc', 'service-doc', 'status']) {
    const { href, type } = api[rel][0];
    const res = await get(href);
    assert.equal(res.status, 200);
    assert.ok(res.headers.get('Content-Type').startsWith(type));
  }
  const ard = await get('/.well-known/ai-catalog.json');
  assert.equal(ard.headers.get('Access-Control-Allow-Origin'), '*');
  for (const entry of (await ard.json()).entries) {
    assert.equal((await get(entry.url)).status, 200);
    assert.ok(entry.representativeQueries.length >= 2);
  }
  const [skill] = (await (await get('/.well-known/agent-skills/index.json')).json()).skills;
  const bytes = await (await get(skill.url)).arrayBuffer();
  assert.equal(skill.digest, 'sha256:' + createHash('sha256').update(Buffer.from(bytes)).digest('hex'));
});

test('MCP discovery, handshake and read-only tool match the REST API', async () => {
  const card = await (await get('/.well-known/mcp/server-card.json')).json();
  const call = (method, params, from = origin) => get(card.transport.endpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: from },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const rpc = async (...args) => (await call(...args)).json();
  assert.deepEqual((await rpc('initialize', {})).result.serverInfo, card.serverInfo);
  const { tools } = (await rpc('tools/list')).result;
  assert.equal(tools.length, 1);
  const { content } = (await rpc('tools/call', { name: tools[0].name })).result;
  assert.deepEqual(JSON.parse(content[0].text), await (await get('/api/portfolio/projects')).json());
  assert.equal((await rpc('tools/call', { name: 'send' })).error.code, -32602);
  assert.equal((await call('ping', {}, 'https://example.org')).status, 403);
  assert.equal((await call('ping', { data: 'x'.repeat(17000) })).status, 413);
});

test('Markdown requires an explicit acceptable preference', () => {
  for (const value of ['*/*', 'text/html', 'text/markdown;q=0', 'text/html,text/markdown;q=0.1']) {
    assert.equal(wantsMarkdown(value), false);
  }
  assert.ok(wantsMarkdown('text/markdown, text/html;q=0.5'));
});

test('WebMCP registers at load and resumes after back/forward navigation', async () => {
  const source = readFileSync(new URL('../webmcp.js', import.meta.url), 'utf8');
  const events = {}, tools = [];
  const window = { addEventListener(name, fn) { events[name] = fn; } };
  const document = { modelContext: { async registerTool(tool, options) { tools.push({ tool, options }); } },
    querySelectorAll: () => [{ id: 'surfay', querySelector: () => ({ textContent: 'Surfay' }) }] };
  vm.runInNewContext(source, { window, document, AbortController, URL, location: new URL(origin + '/?private=1') });
  assert.equal(tools.length, 1);
  const result = await tools[0].tool.execute();
  assert.equal(JSON.parse(result.content[0].text)[0].url, origin + '/#surfay');
  events.pagehide();
  assert.ok(tools[0].options.signal.aborted);
  events.pageshow({ persisted: true });
  assert.equal(tools.length, 2);
});

test('Markdown strips layout indentation and preserves code indentation', () => {
  const html = '    [Read more ](https://example.org/)  \n  \n\n\n```\n`if (x &lt; y) {\n  run();\n}`\n```';
  assert.equal(formatMarkdown(html), '[Read more](https://example.org/)\n\n```\nif (x < y) {\n  run();\n}\n```\n');
});
