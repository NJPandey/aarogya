import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = ['package.json', 'backend/package.json', 'frontend/package.json'];
const manifests = files.map((file) => ({
  file,
  ...JSON.parse(readFileSync(path.join(root, file), 'utf8')),
}));
const version = manifests[0].version;
const mismatched = manifests.filter((manifest) => manifest.version !== version);
if (mismatched.length > 0) {
  console.error(
    `Version drift: ${manifests.map((m) => `${m.file}=${m.version}`).join(', ')}. ` +
      'Keep all workspace manifests on the same semver.',
  );
  process.exit(1);
}
console.log(`AarogyaOS packages are aligned on version ${version}`);
