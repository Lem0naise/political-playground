import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const html = readFileSync('dist/index.html', 'utf8');
const assets = new Set(Array.from(html.matchAll(/(?:src|href)="\/(assets\/[^"]+\.js)"/g), match => match[1]));
assert.ok(assets.size, 'No entry scripts found. Run npm run build first.');
let bytes = 0;
for (const asset of assets) bytes += gzipSync(readFileSync('dist/' + asset)).length;
const limit = 550 * 1024;
console.log(`Entry and module preloads · ${bytes} gzip bytes (budget ${limit})`);
assert.ok(bytes <= limit, 'Initial JavaScript exceeds the budget. Check for eager page or map imports.');
