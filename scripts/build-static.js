import { cp, mkdir, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = path.join(root, 'dist');

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

const rootEntries = await readdir(root, { withFileTypes: true });
for (const entry of rootEntries) {
  if (entry.isFile() && entry.name.endsWith('.html')) {
    await cp(path.join(root, entry.name), path.join(output, entry.name));
  }
}

for (const directory of ['css', 'js', 'src']) {
  await cp(path.join(root, directory), path.join(output, directory), { recursive: true });
}

const publicDirectory = path.join(root, 'public');
for (const entry of await readdir(publicDirectory, { withFileTypes: true })) {
  await cp(
    path.join(publicDirectory, entry.name),
    path.join(output, entry.name),
    { recursive: true }
  );
}
