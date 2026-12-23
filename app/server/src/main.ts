import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createApp } from './app.js';
import { loadOptions } from './config.js';
import { openDatabase, provisionOwner } from './db.js';
import { codeMessage, type SendCode } from './mailer.js';
import { createPush } from './push.js';
import { sendDueReminders } from './reminders.js';

const port = Number(process.env.PORT ?? 8099);
const options = loadOptions(process.env.KALEIDO_OPTIONS_FILE ?? '/data/options.json');
const db = openDatabase(join(process.env.KALEIDO_DATA_DIR ?? '/data', 'kaleido.db'));
provisionOwner(db, options.ownerEmail);
// Local development only: log codes instead of mailing them, on http://localhost.
let mailer: SendCode | undefined;
if (process.env.KALEIDO_DEV_MAILER === 'log' && process.env.NODE_ENV !== 'production') {
  options.publicUrl ??= new URL(`http://localhost:${String(port)}`);
  options.smtp ??= { host: 'log', port: 25, security: 'none', from: 'kaleido@localhost' };
  const preview = join(process.env.KALEIDO_DATA_DIR ?? '/data', 'last-email.html');
  mailer = (to, code, language) => {
    console.log(`Sign-in code for ${to}: ${code} (preview: ${preview})`);
    writeFileSync(
      preview,
      codeMessage(code, language, options.publicUrl ?? new URL('http://localhost')).html,
    );
    return Promise.resolve();
  };
}
const server = createApp({ db, options, mailer });

await server.listen({ port, host: '0.0.0.0' });
console.log(`Kaleido listening on port ${String(port)}`);

const push = options.publicUrl && createPush(db, options.publicUrl);
const reminders =
  push &&
  setInterval(() => {
    sendDueReminders(db, Date.now(), push).catch((error: unknown) => {
      console.error('Could not check the reminders:', error);
    });
  }, 30_000);

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    clearInterval(reminders);
    void server
      .close()
      .then(() => {
        db.close();
      })
      .catch(() => {
        console.error('Could not shut down Kaleido.');
        process.exitCode = 1;
      });
  });
}
