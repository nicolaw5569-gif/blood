// Собирает веб-движок в один classic-скрипт для Android WebView.
// ES-модули (type="module") не загружаются с file:///android_asset/ в WebView
// из-за CORS, поэтому для APK нужен обычный скрипт без import/export.
// Порядок файлов = порядок загрузки модулей браузером (дерево импортов main.js).
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'android', 'app-src', 'assets');
mkdirSync(outDir, { recursive: true });

const files = ['src/math.js', 'src/meshes.js', 'src/renderer.js', 'src/engine.js', 'src/main.js'];
const declared = new Map();
let bundle = '"use strict";\n/* BLOOD 3D Engine — автосборка из src/*.js (android/bundle.mjs). Не редактировать вручную. */\n';

for (const rel of files) {
  let src = readFileSync(join(root, rel), 'utf8');
  // Проверка дублей объявлений верхнего уровня после склейки
  for (const m of src.matchAll(/^(?:const|let|var|function|class)\s+([A-Za-z_$][\w$]*)/gm)) {
    if (declared.has(m[1])) {
      console.error(`Дубль объявления "${m[1]}": ${declared.get(m[1])} и ${rel}`);
      process.exit(1);
    }
    declared.set(m[1], rel);
  }
  src = src
    .replace(/import[\s\S]*?from\s+['"][^'"]+['"];?/g, '') // import ... from '...';
    .replace(/^export\s+/gm, '');                            // export function/const/class
  bundle += `\n/* ===== ${rel} ===== */\n${src}\n`;
}

writeFileSync(join(outDir, 'app.js'), bundle);

// index.html для APK: тот же файл, но скрипт подключается обычным образом
const indexHtml = readFileSync(join(root, 'index.html'), 'utf8')
  .replace('<script type="module" src="src/main.js"></script>', '<script src="app.js"></script>');
if (!indexHtml.includes('app.js')) {
  console.error('Не удалось заменить тег скрипта в index.html');
  process.exit(1);
}
writeFileSync(join(outDir, 'index.html'), indexHtml);
copyFileSync(join(root, 'styles.css'), join(outDir, 'styles.css'));
console.log(`OK: assets/app.js (${(bundle.length / 1024).toFixed(1)} КБ), index.html, styles.css`);
