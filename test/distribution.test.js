import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';

test('the release embeds every media asset and loads no external scripts or styles', async () => {
  const html = await readFile('budget-burner.html', 'utf8');
  const external = html.match(/<script\b[^>]*\bsrc=|<link\b[^>]*\bhref=|@import\s|import\s*\(\s*['"]https?:/i);
  assert.equal(external?.[0], undefined);
  assert.ok(html.includes(await readFile('assets/fire.mp3', 'base64')), 'The original recording must stay intact');
  const renderer = html.match(/id="renderer">([^<]+)</);
  assert.ok(renderer, 'Missing renderer');
  const compressed = Buffer.from(renderer[1], 'base64');
  const source = gunzipSync(compressed);
  assert.ok(source.length > renderer[1].length, 'Renderer should shrink even with Base64 overhead');
  const images = new Map([...html.matchAll(/id="([^"]+)"[^>]*>data:image\/(webp|jpeg);base64,([^<]+)/g)]
    .map(([, id, format, data]) => [id, { format, bytes: Buffer.from(data, 'base64') }]));
  for (const file of await readdir('assets')) {
    if (!file.endsWith('.jpg')) continue;
    const original = await readFile(`assets/${file}`);
    const image = images.get(file.slice(0, -4));
    assert.ok(image, `Missing image: ${file}`);
    if (image.format === 'jpeg') assert.deepEqual(image.bytes, original);
    else {
      assert.equal(image.bytes.readUInt32LE(4) + 8, image.bytes.length, `Invalid RIFF length: ${file}`);
      assert.equal(image.bytes.toString('ascii', 8, 12), 'WEBP');
      assert.ok(image.bytes.length < original.length, `WebP increased size: ${file}`);
    }
  }
});
