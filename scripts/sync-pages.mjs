import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const distDir = path.join(rootDir, 'dist');
const docsDir = path.join(rootDir, 'docs');

function copyDirClean(src, dest) {
  if (fs.existsSync(dest)) {
    fs.rmSync(dest, { recursive: true, force: true });
  }
  fs.cpSync(src, dest, { recursive: true });
}

const builtHtml = path.join(distDir, 'app.html');
if (!fs.existsSync(builtHtml)) {
  throw new Error('dist/app.html not found; run vite build first.');
}

// 0. Ensure dist/index.html exists as well as dist/app.html
fs.copyFileSync(builtHtml, path.join(distDir, 'index.html'));

// 1. Sync root GitHub Pages static bundle (./index.html, ./assets, ./textures)
fs.copyFileSync(builtHtml, path.join(rootDir, 'index.html'));
copyDirClean(path.join(distDir, 'assets'), path.join(rootDir, 'assets'));
copyDirClean(path.join(distDir, 'textures'), path.join(rootDir, 'textures'));

// 2. Sync docs/ folder (if GitHub Pages is configured to /docs)
if (!fs.existsSync(docsDir)) fs.mkdirSync(docsDir, { recursive: true });
fs.copyFileSync(builtHtml, path.join(docsDir, 'index.html'));
copyDirClean(path.join(distDir, 'assets'), path.join(docsDir, 'assets'));
copyDirClean(path.join(distDir, 'textures'), path.join(docsDir, 'textures'));

console.log('Synced dist/ -> root (./index.html, ./assets, ./textures) and ./docs');
