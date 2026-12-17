import { createApp } from './app.js';
import { loadPreviewOptions } from './config.js';

const port = Number(process.env.PORT ?? 8099);
const server = createApp(
  loadPreviewOptions(process.env.KALEIDO_OPTIONS_FILE ?? '/data/options.json'),
);

await server.listen({ port, host: '0.0.0.0' });
console.log(`Kaleido listening on port ${String(port)}`);

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    void server.close().catch(() => {
      console.error('Could not shut down Kaleido.');
      process.exitCode = 1;
    });
  });
}
