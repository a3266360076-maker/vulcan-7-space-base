// 一键重建：把 app.js + three.js 打包内联进 helios-7-space-base.html
// 用法：node .workbuddy/src/build.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
// 优先使用项目根目录的 node_modules（npm install 后），兼容旧的 .workbuddy/build 本地目录
const pkgCandidates = [
  path.join(root, 'package.json'),
  path.join(root, '.workbuddy', 'build', 'package.json'),
];
const pkgPath = pkgCandidates.find((p) => fs.existsSync(p) && fs.existsSync(path.join(path.dirname(p), 'node_modules')));
if (!pkgPath) throw new Error('找不到已安装的依赖，请先在项目根目录执行 npm install');
const require = createRequire(pkgPath);
const esbuild = require('esbuild');

const htmlPath = path.join(root, 'helios-7-space-base.html');
const appPath = path.join(here, 'app.js');

const result = await esbuild.build({
  entryPoints: [appPath],
  bundle: true,
  format: 'iife',
  minify: true,
  target: 'es2020',
  legalComments: 'none',
  write: false,
  logLevel: 'warning',
  nodePaths: [
    path.join(path.dirname(pkgPath), 'node_modules'),
    path.join(root, '.workbuddy', 'build', 'node_modules'),
  ],
});
let bundle = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');

let html = fs.readFileSync(htmlPath, 'utf8');
const marker = '/* three.js r170 + addons + 场景代码 已整体打包内联，离线可用 */';
const mi = html.indexOf(marker);
if (mi < 0) throw new Error('marker not found');
const start = mi + marker.length;
const end = html.indexOf('\n</script>', start);
if (end < 0) throw new Error('end script not found');
html = html.slice(0, start) + '\n' + bundle + html.slice(end);
fs.writeFileSync(htmlPath, html);
console.log('built', htmlPath, (Buffer.byteLength(html) / 1024).toFixed(1) + ' KB');
