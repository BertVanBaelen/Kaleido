import { join } from 'node:path';
import { createApp } from './app.js';
import { loadOptions } from './config.js';
import { openDatabase, provisionOwner } from './db.js';
import type { SendCode } from './mailer.js';

const port = Number(process.env.PORT ?? 8099);
const options = loadOptions(process.env.KALEIDO_OPTIONS_FILE ?? '/data/options.json');
const db = openDatabase(join(process.env.KALEIDO_DATA_DIR ?? '/data', 'kaleido.db'));
provisionOwner(db, options.ownerEmail);
// Local development only: log codes instead of mailing them, on http://localhost.
let mailer: SendCode | undefined;
if (process.env.KALEIDO_DEV_MAILER === 'log' && process.env.NODE_ENV !== 'production') {
  options.publicUrl ??= new URL(`http://localhost:${String(port)}`);
  options.smtp ??= { host: 'log', port: 25, security: 'none', from: 'kaleido@localhost' };
  mailer = (to, code) => {
    console.log(`Sign-in code for ${to}: ${code}`);
    return Promise.resolve();
  };
}
const server = createApp({ db, options, mailer });

await server.listen({ port, host: '0.0.0.0' });
console.log(`Kaleido listening on port ${String(port)}`);

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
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
