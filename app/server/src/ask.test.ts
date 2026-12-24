import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createMcpServer, type Questions } from './mcp.js';
import { seedCategory, signedInApp } from './testApp.js';

const now = Date.parse('2026-12-23T12:00:00Z');
const version = '2026-07-28';
const closing: (() => unknown)[] = [];
afterEach(async () => {
  for (const close of closing.splice(0)) await close();
});

interface Asked {
  body: { feature: string; instructions: string; message: string; mcp_token: string };
  response: ServerResponse;
}

// Home AI as far as Kaleido sees it: it gets the question and decides what to do with it.
async function fakeHomeAi(handle: (asked: Asked) => void) {
  const server = createServer((request: IncomingMessage, response: ServerResponse) => {
    let text = '';
    request.on('data', (chunk) => (text += String(chunk)));
    request.on('end', () => {
      expect(request.headers.authorization).toBe('Bearer project-secret');
      handle({ body: JSON.parse(text) as Asked['body'], response });
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  closing.push(() => {
    server.closeAllConnections();
    server.close();
  });
  const { port } = server.address() as AddressInfo;
  return { url: new URL(`http://127.0.0.1:${String(port)}`), secret: 'project-secret' };
}

const answer = (response: ServerResponse, status: number, body: object) => {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(body));
};

async function app(handle: (asked: Asked) => void) {
  const questions: Questions = new Map();
  const signedIn = signedInApp(now, { ai: await fakeHomeAi(handle) }, questions);
  const mcp = createMcpServer({ db: signedIn.db, questions, now: () => signedIn.clock.now });
  const call = (
    token: string | undefined,
    method: string,
    params: Record<string, unknown> = {},
    headers: Record<string, string> = {},
  ) =>
    mcp.inject({
      method: 'POST',
      url: '/mcp',
      headers: {
        ...(token !== undefined && { authorization: `Bearer ${token}` }),
        'mcp-protocol-version': version,
        'mcp-method': method,
        ...(typeof params.name === 'string' && { 'mcp-name': params.name }),
        ...headers,
      },
      payload: {
        jsonrpc: '2.0',
        id: 1,
        method,
        params: { ...params, _meta: { 'io.modelcontextprotocol/protocolVersion': version } },
      },
    });
  return { ...signedIn, mcp, questions, call };
}

type Call = Awaited<ReturnType<typeof app>>['call'];
const lookUp = async (call: Call, token: string) => {
  const response = await call(token, 'tools/call', {
    name: 'journal_days',
    arguments: { from: '2026-12-22', to: '2026-12-22' },
  });
  return response.json<{ result: { content: { text: string }[] } }>().result.content[0]?.text;
};

const question = { question: 'Waarom ging het gisteren mis?', language: 'nl' };

describe('asking', () => {
  it('is off without the two options', async () => {
    const { request } = signedInApp(now);
    expect((await request('POST', '/api/ask', question)).statusCode).toBe(404);
    expect((await request('GET', '/api/sync')).json()).not.toHaveProperty('canAsk');
    const { request: ready } = await app(() => undefined);
    expect((await ready('GET', '/api/sync')).json()).toMatchObject({ canAsk: true });
  });

  it('lets two people ask at once, each reading only their own journal', async () => {
    const waiting: Asked[] = [];
    const { request, otherUser, call, questions } = await app((asked) => {
      waiting.push(asked);
      if (waiting.length < 2) return;
      for (const { body, response } of waiting) {
        void lookUp(call, body.mcp_token).then((text) => {
          answer(response, 200, { reply: text });
        });
      }
    });
    const other = otherUser();
    const mine = await seedCategory(request, 'Sporten', 'today', { Nee: 90 });
    const theirs = await seedCategory(other, 'Lopen', 'today', { Nee: 90 });
    await mine('2026-12-22', 'Nee', 'mijn geheim');
    await theirs('2026-12-22', 'Nee', 'hun geheim');

    const [first, second] = await Promise.all([
      request('POST', '/api/ask', question),
      other('POST', '/api/ask', question),
    ]);

    expect(first.json()).toMatchObject({ looked: true });
    expect(first.body).toContain('mijn geheim');
    expect(first.body).not.toContain('hun geheim');
    expect(second.body).toContain('hun geheim');
    expect(second.body).not.toContain('mijn geheim');

    for (const { body } of waiting) {
      // The question goes along, the journal does not.
      expect(body.message).toBe(question.question);
      expect(body.feature).toBe('chatbot');
      expect(body.instructions).toBe(
        'Answer in Dutch, addressing the person as "je".\nToday is Wednesday 2026-12-23. Weeks start on Monday.',
      );
      // Answered, so the token is worth nothing now.
      expect((await call(body.mcp_token, 'tools/list')).statusCode).toBe(401);
    }
    expect(questions.size).toBe(0);
  });

  it('says when the model looked nothing up', async () => {
    const { request } = await app(({ response }) => {
      answer(response, 200, { reply: 'Verzonnen.' });
    });
    expect((await request('POST', '/api/ask', question)).json()).toEqual({
      answer: 'Verzonnen.',
      looked: false,
    });
  });

  it.each([
    [429, { error: 'daily_limit' }, 429, 'ai_limit'],
    [403, { error: 'forbidden' }, 502, 'ai_setup'],
    [404, {}, 502, 'ai_setup'],
    [502, { error: 'mcp' }, 502, 'ai_mcp'],
    [502, { error: 'provider' }, 502, 'ai_provider'],
    [500, { error: 'internal' }, 502, 'ai_failed'],
    [200, { reply: '' }, 502, 'ai_failed'],
  ])('names what went wrong for %i %o', async (status, body, expected, error) => {
    const { request, questions } = await app(({ response }) => {
      answer(response, status, body);
    });
    const response = await request('POST', '/api/ask', question);
    expect([response.statusCode, response.json()]).toEqual([expected, { error }]);
    expect(questions.size).toBe(0);
  });

  it('copes with a Home AI that is not there', async () => {
    const { request } = signedInApp(now, {
      ai: { url: new URL('http://127.0.0.1:1'), secret: 'x' },
    });
    expect((await request('POST', '/api/ask', question)).json()).toEqual({
      error: 'ai_unreachable',
    });
  });

  it('refuses an empty or too long question', async () => {
    const { request } = await app(({ response }) => {
      answer(response, 200, { reply: 'x' });
    });
    for (const text of ['', '   ', 'a'.repeat(301)]) {
      const response = await request('POST', '/api/ask', { question: text, language: 'nl' });
      expect(response.statusCode).toBe(400);
    }
  });

  // A question over a real connection that Home AI has not answered yet.
  async function unanswered() {
    let gone: () => void = () => undefined;
    const hungUp = new Promise<void>((done) => (gone = done));
    let asked: () => void = () => undefined;
    const received = new Promise<void>((done) => (asked = done));
    const { server, db, questions } = await app(({ response }) => {
      response.on('close', gone);
      asked();
    });
    const address = await server.listen({ port: 0, host: '127.0.0.1' });
    const { createSession } = await import('./session.js');
    const stop = new AbortController();
    const request = fetch(`${address}/api/ask`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'https://journal.example.com',
        cookie: `kaleido_session=${createSession(db, now, 1)}`,
      },
      body: JSON.stringify(question),
      signal: stop.signal,
    });
    await received;
    return { server, questions, request, stop, hungUp };
  }

  it('stops asking when the person stops', async () => {
    const { server, questions, request, stop, hungUp } = await unanswered();
    closing.push(() => server.close());
    stop.abort();
    await expect(request).rejects.toThrow();
    await hungUp;
    await expect.poll(() => questions.size).toBe(0);
  });

  it('does not make a restart wait for an open question', async () => {
    const { server, request, hungUp } = await unanswered();
    const cut = expect(request).rejects.toThrow();
    await server.close();
    await cut;
    await hungUp;
  });
});

describe('the MCP server', () => {
  // A question that stays open, so that there is a token that works.
  async function open() {
    let token = '';
    let release: () => void = () => undefined;
    let asked: () => void = () => undefined;
    const received = new Promise<void>((done) => (asked = done));
    const made = await app(({ body, response }) => {
      token = body.mcp_token;
      release = () => {
        answer(response, 200, { reply: 'klaar' });
      };
      asked();
    });
    // inject waits for a then, so this starts the request.
    const pending = made.request('POST', '/api/ask', question).then((response) => response);
    await received;
    closing.push(async () => {
      release();
      await pending;
    });
    return { ...made, token };
  }

  it('lets nobody in without a token that works now', async () => {
    const { call, clock, token } = await open();
    expect((await call(undefined, 'tools/list')).statusCode).toBe(401);
    expect((await call('a'.repeat(43), 'tools/list')).statusCode).toBe(401);
    expect((await call(token, 'tools/list')).statusCode).toBe(200);
    clock.now += 61_000;
    expect((await call(token, 'tools/list')).statusCode).toBe(401);
  });

  it('refuses browsers and other methods, and lists its tools', async () => {
    const { call, mcp, token } = await open();
    const browser = await call(token, 'tools/list', {}, { origin: 'https://journal.example.com' });
    expect(browser.statusCode).toBe(403);
    const get = await mcp.inject({
      method: 'GET',
      url: '/mcp',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(get.statusCode).toBe(405);
    const list = (await call(token, 'tools/list')).json<{
      result: { tools: { name: string }[] };
    }>();
    expect(list.result.tools.map((tool) => tool.name)).toEqual(['journal_days', 'journal_links']);
  });

  it('answers what does not fit the standard with its error', async () => {
    const { call, token } = await open();
    const code = async (response: ReturnType<Call>) =>
      (await response).json<{ error: { code: number } }>().error.code;
    expect(await code(call(token, 'tools/list', {}, { 'mcp-method': 'tools/call' }))).toBe(-32020);
    expect(await code(call(token, 'tools/call', { name: 'nope' }))).toBe(-32602);
    expect(await code(call(token, 'prompts/list'))).toBe(-32601);
  });

  it('is not on the port of the website', async () => {
    const { server, token } = await open();
    const response = await server.inject({
      method: 'POST',
      url: '/mcp',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.statusCode).toBe(404);
  });
});
