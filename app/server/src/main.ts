import { join } from 'node:path';
import { createApp } from './app.js';
import { loadOptions } from './config.js';
import { openDatabase, provisionOwner } from './db.js';

const port = Number(process.env.PORT ?? 8099);
const options = loadOptions(process.env.KALEIDO_OPTIONS_FILE ?? '/data/options.json');
const db = openDatabase(join(process.env.KALEIDO_DATA_DIR ?? '/data', 'kaleido.db'));
provisionOwner(db, options.ownerEmail);
const server = createApp({ db, options });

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
