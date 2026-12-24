import { writeFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { createApp } from './app.js';
import { backUpDaily, restoreCopy } from './backup.js';
import { loadOptions } from './config.js';
import { openDatabase, provisionUsers } from './db.js';
import { codeMessage, type SendCode } from './mailer.js';
import { createMcpServer, type Questions } from './mcp.js';
import { createPush } from './push.js';
import { sendDueReminders } from './reminders.js';

const port = Number(process.env.PORT ?? 8099);
const options = loadOptions(process.env.KALEIDO_OPTIONS_FILE ?? '/data/options.json');
const dataDir = process.env.KALEIDO_DATA_DIR ?? '/data';
const databasePath = join(dataDir, 'kaleido.db');
const backupDir = process.env.KALEIDO_BACKUP_DIR ?? join(dataDir, 'backups');
try {
  if (restoreCopy(backupDir, databasePath, Date.now())) {
    console.log('Went back to restore.db. The journal from before is next to it.');
  }
} catch (error) {
  console.error('Could not go back to restore.db, so the current journal stays:', error);
}
const db = openDatabase(databasePath);
provisionUsers(db, options.ownerEmail, options.otherEmails);
// Local development only: log codes instead of mailing them, on http://localhost.
let mailer: SendCode | undefined;
if (process.env.KALEIDO_DEV_MAILER === 'log' && process.env.NODE_ENV !== 'production') {
  options.publicUrl ??= new URL(`http://localhost:${String(port)}`);
  options.smtp ??= { host: 'log', port: 25, security: 'none', from: 'kaleido@localhost' };
  const preview = join(dataDir, 'last-email.html');
  mailer = (to, code, language) => {
    console.log(`Sign-in code for ${to}: ${code} (preview: ${preview})`);
    writeFileSync(
      preview,
      codeMessage(code, language, options.publicUrl ?? new URL('http://localhost')).html,
    );
    return Promise.resolve();
  };
}
const questions: Questions = new Map();
const server = createApp({ db, options, mailer, questions });

await server.listen({ port, host: '0.0.0.0' });
console.log(`Kaleido listening on port ${String(port)}`);

// For Home AI only: the add-on does not publish this port.
const mcp = options.ai && createMcpServer({ db, questions });
if (mcp) {
  const mcpPort = Number(process.env.MCP_PORT ?? 8098);
  await mcp.listen({ port: mcpPort, host: '0.0.0.0' });
  console.log(`MCP address for Home AI: http://${hostname()}:${String(mcpPort)}/mcp`);
}

const push = options.publicUrl && createPush(db, options.publicUrl);
const reminders =
  push &&
  setInterval(() => {
    sendDueReminders(db, Date.now(), push).catch((error: unknown) => {
      console.error('Could not check the reminders:', error);
    });
  }, 30_000);

const backUp = () => {
  try {
    backUpDaily(db, backupDir, Date.now());
  } catch (error) {
    console.error('Could not make the daily backup:', error);
  }
};
backUp();
const backups = setInterval(backUp, 60 * 60 * 1000);

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    clearInterval(reminders);
    clearInterval(backups);
    void Promise.all([server.close(), mcp?.close()])
      .then(() => {
        db.close();
      })
      .catch(() => {
        console.error('Could not shut down Kaleido.');
        process.exitCode = 1;
      });
  });
}
