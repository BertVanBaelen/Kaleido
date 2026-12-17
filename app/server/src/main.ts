import { createApp } from './app.js';

const port = Number(process.env.PORT ?? 8099);
const server = createApp();

server.listen(port, '0.0.0.0', () => {
  console.log(`Kaleido listening on port ${String(port)}`);
});

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}
