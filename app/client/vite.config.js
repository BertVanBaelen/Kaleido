import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig } from 'vite';

// Writes dist/sw.js: sw.js with the built files it caches and a version that changes with them.
const serviceWorker = {
  name: 'service-worker',
  apply: 'build',
  writeBundle({ dir }) {
    const source = readFileSync(new URL('sw.js', import.meta.url), 'utf8');
    const hash = createHash('sha256').update(source);
    const files = readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && !/^sw\.js$|\.(txt|map)$/.test(entry.name))
      .map((entry) => relative(dir, join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
      .sort();
    for (const file of files) hash.update(file).update(readFileSync(join(dir, file)));
    const urls = files.map((file) => (file === 'index.html' ? '/' : `/${file}`));
    const version = hash.digest('hex').slice(0, 16);
    writeFileSync(
      join(dir, 'sw.js'),
      `const version = ${JSON.stringify(version)};\nconst files = ${JSON.stringify(urls)};\n${source}`,
    );
  },
};

export default defineConfig({ plugins: [serviceWorker] });
