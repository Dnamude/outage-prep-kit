#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_FILE = path.join(ROOT, 'offline-standalone', 'outage-prep-kit-offline.html');

function readText(relPath) {
  const full = path.join(ROOT, relPath);
  if (!fs.existsSync(full)) {
    throw new Error(`Missing required source file: ${relPath}`);
  }
  return fs.readFileSync(full, 'utf8');
}

function buildStandaloneHtml() {
  let html = readText('index.html');

  // Strip PWA manifest and apple-touch-icon links (standalone file:// bundle)
  html = html.replace(/^[ \t]*<link\b[^>]*\bhref=(["'])\.\/manifest\.webmanifest\1[^>]*>\r?\n?/gmi, '');
  html = html.replace(/^[ \t]*<link\b[^>]*\brel=(["'])apple-touch-icon\1[^>]*>\r?\n?/gmi, '');

  // Inline SVG favicon as base64 data URI
  const iconSvg = fs.readFileSync(path.join(ROOT, 'icons', 'icon.svg'));
  const iconB64 = iconSvg.toString('base64');
  html = html.replace(
    /<link\b[^>]*\bhref=(["'])\.\/icons\/icon\.svg\1[^>]*>/gi,
    () => `<link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,${iconB64}">`
  );

  // Inline styles.css
  const css = readText('styles.css').replace(/<\/style/gi, '<\\/style');
  html = html.replace(
    /<link\b[^>]*\brel=(["'])stylesheet\1[^>]*\bhref=(["'])\.\/styles\.css\2[^>]*>/gi,
    () => `<style>\n${css}\n</style>`
  );

  // Inline each local <script src="./*.js"> in exact document order
  html = html.replace(
    /<script\b([^>]*?)\bsrc=(["'])\.\/([^"']+\.js)\2([^>]*)>\s*<\/script>/gi,
    (_match, _pre, _q, relJs) => {
      const js = readText(relJs).replace(/<\/script/gi, '<\\/script');
      return `<script>\n${js}\n</script>`;
    }
  );

  // Remove any pre-existing build meta tag before hashing for determinism
  html = html.replace(/^[ \t]*<meta\b[^>]*\bname=(["'])build\1[^>]*>\r?\n?/gmi, '');

  const hash = crypto.createHash('sha256').update(html, 'utf8').digest('hex').slice(0, 16);
  const buildMeta = `  <meta name="build" content="sha256:${hash}">\n`;
  html = html.replace(/<\/head>/i, () => `${buildMeta}</head>`);

  return { html, hash };
}

function main() {
  const args = new Set(process.argv.slice(2));
  const checkOnly = args.has('--check');

  const { html, hash } = buildStandaloneHtml();

  if (checkOnly) {
    if (!fs.existsSync(OUT_FILE)) {
      console.error(`Standalone bundle missing: ${path.relative(ROOT, OUT_FILE)}`);
      process.exit(1);
    }
    const existing = fs.readFileSync(OUT_FILE, 'utf8');
    // Compare exact content, or ignore legacy timestamp prefix before sha256 if present
    const normalizeStamp = (s) =>
      s.replace(/<meta\b[^>]*\bname=(["'])build\1[^>]*\bcontent=(["'])[^"']*?(sha256:[0-9a-f]+)\2[^>]*>/gi, '<meta name="build" content="$3">');
    if (existing !== html && normalizeStamp(existing) !== normalizeStamp(html)) {
      console.error(`Standalone bundle out of sync (${path.relative(ROOT, OUT_FILE)}). Run "npm run build".`);
      process.exit(1);
    }
    console.log(`Standalone bundle up to date (sha256:${hash}).`);
    return;
  }

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, html, 'utf8');
  console.log(`Built ${path.relative(ROOT, OUT_FILE)} (${Buffer.byteLength(html, 'utf8')} bytes, sha256:${hash}).`);
}

main();
