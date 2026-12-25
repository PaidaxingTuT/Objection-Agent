import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const frontendRoot = path.resolve(__dirname, '..');
const srcRoot = path.resolve(frontendRoot, '..', 'src');
const outRoot = path.resolve(frontendRoot, 'public', 'assets');

/** 同步立绘时跳过的角色子目录 */
const EXCLUDED_SPRITE_DIRS = new Set(['ema']);

/** 资源同步映射表：将仓库根目录 src/ 映射至 frontend/public/assets/ */
const MAPPINGS = [
  { from: 'bg', to: 'bg' },
  { from: 'sprites', to: 'sprites', excludeSubdirs: EXCLUDED_SPRITE_DIRS },
  { from: 'ui', to: 'ui' },
  { from: 'audio/bgm', to: 'audio/bgm' },
  { from: 'audio/sfx', to: 'audio/sfx' },
  { from: 'portable-objection/img', to: 'banners' },
  { from: 'portable-objection/sound/cbt', to: 'audio/voice/cbt' },
  { from: 'portable-objection/sound/yuj', to: 'audio/voice/yuj' },
  { from: 'fonts/zpix.ttf', to: 'fonts/zpix.ttf', isFile: true },
];

let copiedCount = 0;
let skippedCount = 0;

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function copyFileIfNeeded(srcFile, destFile) {
  ensureDir(path.dirname(destFile));
  if (fs.existsSync(destFile)) {
    const srcStat = fs.statSync(srcFile);
    const destStat = fs.statSync(destFile);
    if (srcStat.size === destStat.size && srcStat.mtimeMs <= destStat.mtimeMs) {
      skippedCount += 1;
      return;
    }
  }
  fs.copyFileSync(srcFile, destFile);
  copiedCount += 1;
}

function copyDirRecursive(srcDir, destDir, excludeSubdirs) {
  if (!fs.existsSync(srcDir)) {
    return;
  }
  ensureDir(destDir);
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory() && excludeSubdirs && excludeSubdirs.has(entry.name)) {
      continue;
    }
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else if (entry.isFile()) {
      copyFileIfNeeded(srcPath, destPath);
    }
  }
}

function main() {
  if (!fs.existsSync(srcRoot)) {
    console.warn(`[素材同步] 未找到源素材目录：${srcRoot}（将启用零素材兜底模式）`);
    return;
  }

  ensureDir(outRoot);

  // 清理已排除的立绘子目录（防止历史同步产物残留）
  for (const dirName of EXCLUDED_SPRITE_DIRS) {
    const staleDir = path.join(outRoot, 'sprites', dirName);
    if (fs.existsSync(staleDir)) {
      fs.rmSync(staleDir, { recursive: true, force: true });
    }
  }

  for (const mapping of MAPPINGS) {
    const srcPath = path.join(srcRoot, mapping.from);
    const destPath = path.join(outRoot, mapping.to);
    if (!fs.existsSync(srcPath)) {
      console.warn(`[素材同步] 可选素材缺失，已跳过：${mapping.from}`);
      continue;
    }
    if (mapping.isFile) {
      copyFileIfNeeded(srcPath, destPath);
    } else {
      copyDirRecursive(srcPath, destPath, mapping.excludeSubdirs);
    }
  }

  const total = copiedCount + skippedCount;
  console.log(
    `[素材同步] 完成：共就绪 ${total} 个素材文件（新复制 ${copiedCount} 个，已最新 ${skippedCount} 个）-> ${outRoot}`
  );
}

main();
