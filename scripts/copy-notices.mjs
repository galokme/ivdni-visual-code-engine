import { copyFile, mkdir } from 'node:fs/promises';
const out = 'fixture/dist';
await mkdir(out, { recursive: true });
for (const file of ['LICENSE', 'THIRD_PARTY_NOTICES.md', 'THIRD_PARTY_LICENSES.md']) {
  await copyFile(file, `${out}/${file}`);
}
