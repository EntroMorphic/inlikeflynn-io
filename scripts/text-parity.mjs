#!/usr/bin/env node
/* ============================================================================
   scripts/text-parity.mjs — keeps the text edition (site/text/*.html) in step with
   the rich pages. No dependencies; runs in CI.

       node scripts/text-parity.mjs            # report; exits 1 on unexplained drift
       node scripts/text-parity.mjs --baseline # accept today's differences into
                                               # scripts/text-parity.ignore

   How it works: it pulls the copy out of each page's <main>, splits it into
   sentences, and checks every sentence of the rich page appears in its text twin
   (and the reverse). Differences that are intentional — layout labels, table rows
   the text edition writes out longhand, extra links — are listed one per line in
   scripts/text-parity.ignore. Anything else is drift: fix the copy, or, if the
   difference is deliberate, add it to the ignore file with --baseline.
   ========================================================================== */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = join(ROOT, 'site');
const IGNORE = join(ROOT, 'scripts', 'text-parity.ignore');
const PAIRS = [
  ['index.html', 'text/index.html'],
  ['why-flynn.html', 'text/why-flynn.html'],
  ['pages/validation.html', 'text/validation.html'],
  ['pages/whitepaper.html', 'text/whitepaper.html'],
  ['pages/tiers.html', 'text/tiers.html'],
  ['pages/industries.html', 'text/industries.html'],
  ['pages/roadmap.html', 'text/roadmap.html'],
  ['pages/team.html', 'text/team.html'],
  ['pages/two-birds-one-stone.html', 'text/two-birds-one-stone.html'],
  ['404.html', 'text/404.html'],
];

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', middot: '·', mdash: '—', ndash: '–',
  rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…', times: '×', rarr: '→', larr: '←', darr: '↓', uarr: '↑',
  dagger: '†', Dagger: '‡', ddagger: '‡', deg: '°', sup2: '²', plusmn: '±', le: '≤', ge: '≥', check: '✓', copy: '©', reg: '®', trade: '™', bull: '•', minus: '−' };
const decode = (s) => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&([a-z0-9]+);/gi, (m, n) => ENT[n] ?? ENT[n.toLowerCase()] ?? m);

const BLOCK = 'p|div|li|ul|ol|h[1-6]|tr|td|th|br|dt|dd|dl|figcaption|figure|section|article|header|footer|blockquote|table|thead|tbody|nav|aside|pre|main|hr';

// Returns [{text, kind}] — kind is 'heading', 'pre' or 'body'.
function chunks(html) {
  const m = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  let s = m ? m[1] : html;
  s = s.replace(/<!--[\s\S]*?-->/g, ' ')
       .replace(/<(script|style|svg|template|noscript|iframe|canvas)\b[\s\S]*?<\/\1>/gi, ' ');
  const out = [];
  // tag headings and preformatted blocks so the reverse check can treat them separately
  // (\u0004 = a line break we want to keep; real source newlines are only whitespace)
  s = s.replace(/<(h[1-6])\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, t, inner) => `\u0004\u0001H${inner.replace(/<br\b[^>]*>/gi, ' ')}\u0002\u0004`)
       .replace(/<pre\b[^>]*>([\s\S]*?)<\/pre>/gi, (_, inner) => `\u0004\u0001P${inner.replace(/\n/g, '\u0003')}\u0002\u0004`)
       .replace(/<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/gi, (_, inner) => `\u0004\u0001P${inner}\u0002\u0004`);
  s = s.replace(/[ \t\r\n]+/g, ' ');
  s = s.replace(new RegExp(`<\\/?(?:${BLOCK})\\b[^>]*>`, 'gi'), '\n')
       .replace(/<[^>]+>/g, ' ')                                         // inline tags: keep words apart
       .replace(/ +([.,;:!?)])/g, '$1')
       .replace(/\u0004/g, '\n');
  for (let line of decode(s).split('\n')) {
    let kind = 'body';
    const mm = line.match(/\u0001([HP])([\s\S]*)\u0002/);
    if (mm) { kind = mm[1] === 'H' ? 'heading' : 'pre'; line = mm[2]; }
    line = line.replace(/\u0003/g, '\n').replace(/[\u0001\u0002]/g, '');
    for (const l of line.split('\n')) { const t = l.replace(/\s+/g, ' ').trim(); if (t) out.push({ text: t, kind }); }
  }
  return out;
}

const norm = (s) => s.toLowerCase()
  .replace(/[‘’`]/g, "'").replace(/[“”]/g, '"')
  .replace(/✓\s*/g, 'yes ').replace(/[—–‑]/g, ' ').replace(/[→←↓↑]/g, ' ')
  .replace(/\s+[-·|/]\s+/g, ' ').replace(/·/g, ' ').replace(/[†‡]/g, '').replace(/&/g, 'and')
  .replace(/\s+/g, ' ').replace(/^[\s\-·:]+|[\s.\-·:,;]+$/g, '').trim();

const words = (s) => (s.match(/[a-z0-9$%][a-z0-9$%.,'+/-]*/gi) || []).length;
const sentences = (t) => t.split(/(?<=[.!?])\s+(?=[A-Z0-9"“‘(])/);
const isLabel = (t) => !/[a-z]/.test(t);          // ALL-CAPS eyebrows and chips: layout, not copy

function missing(fromChunks, toText, { reverse }) {
  const out = [];
  for (const { text, kind } of fromChunks) {
    if (reverse && (kind === 'heading' || kind === 'pre')) continue;   // text edition re-composes these on purpose
    if (isLabel(text)) continue;
    for (const sent of sentences(text)) {
      const n = norm(sent);
      if (words(n) < 3) continue;
      if (toText.includes(n)) continue;
      const after = n.match(/^[^:]{1,40}: (.+)$/);                     // "OEM: …", "Flynn: …" rows
      if (after && words(after[1]) >= 1 && toText.includes(after[1])) continue;
      out.push(n);
    }
  }
  return [...new Set(out)];
}

const ignore = existsSync(IGNORE)
  ? new Set(readFileSync(IGNORE, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')))
  : new Set();

const found = [];
for (const [rich, text] of PAIRS) {
  const R = chunks(readFileSync(join(SITE, rich), 'utf8'));
  const T = chunks(readFileSync(join(SITE, text), 'utf8'));
  const joined = (cs) => ' ' + cs.map((c) => norm(c.text)).join(' ¦ ') + ' ';
  const tAll = joined(T), rAll = joined(R);
  for (const n of missing(R, tAll, { reverse: false })) found.push(`${rich} > ${n}`);
  for (const n of missing(T, rAll, { reverse: true })) found.push(`${text} > ${n}`);
}

if (process.argv.includes('--baseline')) {
  const header = [
    '# Accepted differences between rich pages and the text edition (scripts/text-parity.mjs).',
    '# One per line: "<file> > <normalized sentence>". Lines starting with # are comments.',
    '# Regenerate with: node scripts/text-parity.mjs --baseline  (then review the diff!)',
    '',
  ];
  writeFileSync(IGNORE, header.concat(found.sort()).join('\n') + '\n');
  console.log(`text-parity: wrote ${found.length} accepted difference(s) to scripts/text-parity.ignore`);
  process.exit(0);
}

const drift = found.filter((f) => !ignore.has(f));
const stale = [...ignore].filter((i) => !found.includes(i));
for (const d of drift) console.log('DRIFT  ' + d);
for (const s of stale) console.log('STALE  ' + s + '   (no longer differs; remove from the ignore file)');
console.log(`text-parity: ${PAIRS.length} page pairs, ${found.length - drift.length} accepted difference(s), ${drift.length} drift, ${stale.length} stale ignore line(s).`);
if (drift.length) {
  console.log('Each DRIFT line is copy on one side that the other side lacks. Update the text edition (or the rich page),');
  console.log('or, if the difference is deliberate, run: node scripts/text-parity.mjs --baseline');
  process.exit(1);
}
