import fs from 'node:fs';
import path from 'node:path';
import { fr } from '../src/i18n/fr.js';
import { en } from '../src/i18n/en.js';

const ROOT = process.cwd();
const SCAN_DIRS = ['index.html', 'src', 'api', 'vercel.json'];
const EXTS = new Set(['.html', '.css', '.js', '.mjs', '.json']);

const failures = [];

function walk(rel) {
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) return [];
  const stat = fs.statSync(full);
  if (stat.isFile()) return [rel];
  const out = [];
  for (const name of fs.readdirSync(full)) {
    out.push(...walk(path.join(rel, name)));
  }
  return out;
}

const files = SCAN_DIRS.flatMap((d) => walk(d)).filter((f) => EXTS.has(path.extname(f)));

const RULES = [
  {
    name: 'forbidden-slate-hex',
    regex: /#(0f172a|111827|1e293b|18181b)\b/i,
  },
  {
    name: 'forbidden-color-words-in-css',
    regex: /\b(cyan|teal|indigo|violet|purple|rebeccapurple|magenta|neon|dodgerblue|royalblue|cornflowerblue|deepskyblue|skyblue|steelblue|aqua)\b/i,
    onlyExt: ['.css', '.html'],
  },
  {
    name: 'forbidden-backdrop-blur',
    regex: /backdrop-filter|\bblur\s*\(/i,
    onlyExt: ['.css', '.html', '.js'],
  },
  {
    name: 'forbidden-box-shadow',
    regex: /box-shadow\s*:/i,
    onlyExt: ['.css', '.html', '.js'],
  },
  {
    name: 'forbidden-gradients',
    regex: /(linear|radial|conic)-gradient\s*\(/i,
    onlyExt: ['.css', '.html', '.js'],
  },
  {
    name: 'forbidden-large-radius',
    regex: /border-radius\s*:\s*([3-9]|\d{2,})px/i,
    onlyExt: ['.css', '.html'],
  },
  {
    name: 'forbidden-dom-sinks',
    regex: /\b(innerHTML|outerHTML|insertAdjacentHTML|document\.write)\b|\beval\s*\(/,
    onlyExt: ['.js', '.html'],
  },
  {
    name: 'forbidden-external-cdn',
    regex: /https?:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com)/i,
  },
  {
    name: 'forbidden-emoji',
    regex: /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u,
  },
  {
    name: 'possible-hardcoded-secret',
    regex: /\b(sk-[a-zA-Z0-9]{20,}|ghp_[a-zA-Z0-9]{20,}|vcp_[a-zA-Z0-9]{20,})\b/,
  },
];

// Check CSS/palette hex colors for cool blue/cyan/violet hue saturation
function isForbiddenCoolHex(hex) {
  const clean = hex.replace('#', '').toLowerCase();
  // Exact user-specified ARCHIVAL PAPER forest green (--ok)
  if (clean === '2e5e44') return false;
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  if (full.length !== 6) return false;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  // Reject obvious blue/cyan/indigo/violet accents (B noticeably above R)
  if (b - r >= 22 && b >= 80) return true;
  if (g - r >= 35 && b - r >= 18) return true;
  return false;
}

for (const rel of files) {
  const ext = path.extname(rel);
  const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const lines = content.split('\n');

  for (const rule of RULES) {
    if (rule.onlyExt && !rule.onlyExt.includes(ext)) continue;
    lines.forEach((line, idx) => {
      if (rule.regex.test(line)) {
        failures.push(`[${rule.name}] ${rel}:${idx + 1} -> ${line.trim().slice(0, 120)}`);
      }
    });
  }

  if (ext === '.css' || rel.endsWith('palette.js')) {
    const matches = content.match(/#[0-9a-fA-F]{3,6}\b|0x[0-9a-fA-F]{6}\b/g) || [];
    for (const token of matches) {
      const hex = token.startsWith('0x') ? `#${token.slice(2)}` : token;
      if (isForbiddenCoolHex(hex)) {
        failures.push(`[forbidden-cool-hue] ${rel} -> ${token}`);
      }
    }
  }
}

// Check 100% FR/EN i18n key parity
function flattenKeys(obj, prefix = '') {
  const keys = [];
  for (const [k, v] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      keys.push(...flattenKeys(v, full));
    } else if (Array.isArray(v)) {
      keys.push(`${full}[len=${v.length}]`);
    } else {
      keys.push(full);
    }
  }
  return keys.sort();
}

const frKeys = flattenKeys(fr);
const enKeys = flattenKeys(en);
const frSet = new Set(frKeys);
const enSet = new Set(enKeys);
for (const k of frKeys) {
  if (!enSet.has(k)) failures.push(`[i18n-missing-en] ${k}`);
}
for (const k of enKeys) {
  if (!frSet.has(k)) failures.push(`[i18n-missing-fr] ${k}`);
}

if (failures.length > 0) {
  console.error(`Static audit FAILED (${failures.length} issues):`);
  for (const f of failures) console.error('  ' + f);
  process.exit(1);
}

console.log(`Static audit PASSED across ${files.length} files.`);
console.log(`i18n parity verified: ${frKeys.length} FR keys == ${enKeys.length} EN keys.`);
