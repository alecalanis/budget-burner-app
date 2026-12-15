import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';

async function bundle(entry) {
  const { outputFiles } = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: 'esm',
    target: 'es2022',
    minify: true,
    loader: { '.glsl': 'text', '.mp3': 'base64' }
  });
  return outputFiles[0].text;
}

async function embedImage(id, ratio) {
  const path = `assets/${id}.jpg`;
  const jpeg = await readFile(path);
  // Pipe the complete image; the WebP muxer needs seekable output to finalize large RIFF headers.
  const webp = execFileSync('ffmpeg', [
    '-v', 'error', '-i', path, '-c:v', 'libwebp', '-quality', ratio ? '84' : '80',
    '-compression_level', '6', '-f', 'image2pipe', 'pipe:1'
  ]);
  const [format, image] = webp.length < jpeg.length ? ['webp', webp] : ['jpeg', jpeg];
  const size = ratio ? ` data-ratio="${ratio.toFixed(7)}"` : '';
  return `<script type="application/octet-stream" id="${id}"${size}>data:image/${format};base64,${image.toString('base64')}</script>`;
}

const ratios = JSON.parse(await readFile('assets/ratios.json', 'utf8'));
const images = await Promise.all([...Object.keys(ratios), 'bark', 'height', 'charcoal'].map(id => embedImage(id, ratios[id])));
const renderer = await bundle('src/fireplace.js');
const license = await readFile('node_modules/three/LICENSE', 'utf8');
const parts = {
  images: images.join('\n'),
  renderer: gzipSync(renderer, { level: 9 }).toString('base64'),
  css: await readFile('src/style.css', 'utf8'),
  js: `/* Three.js\n${license} */\n${await bundle('src/main.js')}`
};
const template = await readFile('src/index.html', 'utf8');
const html = template.replace(/\{\{(\w+)\}\}/g, (_, name) => {
  if (!Object.hasOwn(parts, name)) throw new Error(`Unknown template slot: ${name}`);
  return parts[name];
});
await writeFile('budget-burner.html', html);
