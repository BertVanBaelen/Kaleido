// The MCP server that Home AI calls while it answers a question of this app. It has its own port,
// which the add-on does not publish. The wire: docs/mcp-for-apps.md of github.com/BertVanBaelen/home-ai.
import type { DatabaseSync } from 'node:sqlite';
import Fastify, { type FastifyInstance, type FastifyReply } from 'fastify';
import { hashSecret } from './session.js';
import { journalDays, journalLinks, type Language } from './tools.js';

// One open question, under the hash of its token. The token alone says whose journal is read.
export interface Question {
  userId: number;
  language: Language;
  ends: number;
  // Lookups that succeeded; none means the answer is not from the journal.
  looked: number;
}
export type Questions = Map<string, Question>;

const version = '2026-07-28';
const versionKey = 'io.modelcontextprotocol/protocolVersion';
const date = (description: string) => ({ type: 'string', description });

const tools = [
  {
    name: 'journal_days',
    description:
      "The person's journal for a period of at most 31 days. For up to 7 days: per day the status of every category (good, fair or bad) and the notes. For longer periods: per category the number of days per status, the most recent bad days and the notes. Use it for any question about what happened in a period.",
    inputSchema: {
      type: 'object',
      properties: {
        from: date('First day, as YYYY-MM-DD'),
        to: date('Last day, as YYYY-MM-DD'),
      },
      required: ['from', 'to'],
    },
    run: journalDays,
  },
  {
    name: 'journal_links',
    description:
      'Which categories go together over the last 26 weeks, for example whether a bad night is often followed by a missed workout. Use it for questions about why something is hard. It only reports links that are unlikely to be chance.',
    inputSchema: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          description: 'One category, for its links in both directions; leave out for all of them',
        },
      },
    },
    run: journalLinks,
  },
];

export function questionOf(questions: Questions, header: string | undefined, now: number) {
  const token = /^Bearer (\S+)$/.exec(header ?? '')?.[1];
  const question = token === undefined ? undefined : questions.get(hashSecret(token));
  return question !== undefined && question.ends > now ? question : undefined;
}

interface Call {
  id?: unknown;
  method?: unknown;
  params?: {
    name?: unknown;
    arguments?: unknown;
    _meta?: Record<string, unknown>;
  };
}

const result = (reply: FastifyReply, id: unknown, value: object) =>
  reply.send({ jsonrpc: '2.0', id, result: { resultType: 'complete', ...value } });

const refuse = (
  reply: FastifyReply,
  status: number,
  id: unknown,
  code: number,
  message: string,
  data?: object,
) => reply.code(status).send({ jsonrpc: '2.0', id, error: { code, message, data } });

export function createMcpServer({
  db,
  questions,
  now = Date.now,
}: {
  db: DatabaseSync;
  questions: Questions;
  now?: () => number;
}): FastifyInstance {
  const server = Fastify({ bodyLimit: 64 * 1024 });

  // Before the body is read. A browser sends an Origin, Home AI does not.
  server.addHook('onRequest', async (request, reply) => {
    if (request.headers.origin !== undefined) return reply.code(403).send();
    if (!questionOf(questions, request.headers.authorization, now())) {
      return reply.code(401).send();
    }
  });

  server.route({
    method: ['GET', 'PUT', 'PATCH', 'DELETE'],
    url: '/mcp',
    handler: (_request, reply) => reply.code(405).send(),
  });

  server.post('/mcp', (request, reply) => {
    // Still open: it can end between the hook and here.
    const question = questionOf(questions, request.headers.authorization, now());
    if (!question) return reply.code(401).send();
    const { id, method, params } = (request.body ?? {}) as Call;
    const asked = params?._meta?.[versionKey];
    if (asked === undefined) return refuse(reply, 400, id, -32602, `_meta needs ${versionKey}`);
    const { headers } = request;
    if (
      headers['mcp-protocol-version'] !== asked ||
      headers['mcp-method'] !== method ||
      (method === 'tools/call' && headers['mcp-name'] !== params?.name)
    ) {
      return refuse(reply, 400, id, -32020, 'The headers do not match the body');
    }
    if (asked !== version) {
      return refuse(reply, 400, id, -32022, 'Unsupported protocol version', {
        supported: [version],
        requested: asked,
      });
    }
    const cache = { ttlMs: 0, cacheScope: 'private' };
    if (method === 'server/discover') {
      return result(reply, id, {
        supportedVersions: [version],
        capabilities: { tools: {} },
        ...cache,
      });
    }
    if (method === 'tools/list') {
      const list = tools.map(({ name, description, inputSchema }) => ({
        name,
        description,
        inputSchema,
      }));
      return result(reply, id, { tools: list, ...cache });
    }
    if (method === 'tools/call') {
      const tool = tools.find(({ name }) => name === params?.name);
      if (!tool) return refuse(reply, 400, id, -32602, 'Unknown tool');
      const args = (
        typeof params?.arguments === 'object' && params.arguments !== null ? params.arguments : {}
      ) as Record<string, unknown>;
      let outcome;
      try {
        outcome = tool.run(db, question.userId, args, question.language, now());
      } catch (error) {
        console.error(`Ask: tool ${tool.name} failed:`, error);
        outcome = { text: 'The tool failed.', isError: true };
      }
      // Never the arguments or the result: both can hold the person's own words.
      console.log(`Ask: tool ${tool.name}: ${outcome.isError ? 'refused or failed' : 'ok'}`);
      if (!outcome.isError) question.looked++;
      return result(reply, id, {
        content: [{ type: 'text', text: outcome.text }],
        isError: outcome.isError ?? false,
      });
    }
    return refuse(reply, 404, id, -32601, 'Unknown method');
  });
  return server;
}
