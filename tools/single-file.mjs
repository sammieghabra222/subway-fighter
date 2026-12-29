// Packs the built game into one HTML file you can double-click: no server, no install.
import fs from 'fs';
import path from 'path';
const D = 'dist',
  A = path.join(D, 'assets');
let html = fs.readFileSync(path.join(D, 'index.html'), 'utf8');
const js = html.match(/<script[^>]*src="([^"]+)"[^>]*><\/script>/),
  css = html.match(/<link[^>]*href="([^"]+\.css)"[^>]*>/);
const code = fs
  .readFileSync(path.join(D, js[1]), 'utf8')
  .replace(/<\/script/g, '<\\/script')
  .replace(/<!--/g, '<\\!--');
const walk = (d) =>
  fs
    .readdirSync(d, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const files = walk(A)
  .map((f) => path.relative(A, f).split(path.sep).join('/'))
  .filter((f) => !/\.(js|css)$/.test(f));
const map = {};
let data = '';
files.forEach((f, i) => {
  map[f] = 'asset' + i;
  data += `<script type="application/octet-stream" id="asset${i}">${fs.readFileSync(path.join(A, f)).toString('base64')}</script>\n`;
});
html = html
  .replace(js[0], '')
  .replace(css[0], () => `<style>${fs.readFileSync(path.join(D, css[1]), 'utf8')}</style>`)
  .replace(
    '</body>',
    () => `${data}<script>globalThis.__ASSETS=${JSON.stringify(map)}</script>\n<script type="module">${code}</script>\n</body>`,
  );
fs.mkdirSync('release', { recursive: true });
fs.writeFileSync('release/Subway Fighter.html', html);
console.log('release/Subway Fighter.html', (html.length / 1e6).toFixed(1), 'MB');
