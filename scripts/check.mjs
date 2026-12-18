#!/usr/bin/env node
/* ============================================================================
   scripts/check.mjs — every repo-side check CI runs, in one command:

       npm run check        (or: node scripts/check.mjs)

   1. Cache stamps   — one ?v= stamp across site/ HTML, matching VERSION in
                       site/sw.js and `var V` in site-nav.js / site-footer.js
   2. Integrity      — every three.min.js <script integrity> matches the file
   3. Local links    — every href/src/srcset inside site/ points at a real file
   4. Text edition   — scripts/text-parity.mjs (site/text/ says what the rich pages say)
   5. Copy rules     — no patent language; no href="#" placeholders

   External links are checked in CI by lychee. No dependencies; Node 20+.
   ========================================================================== */
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, relative, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = join(ROOT, 'site');
const rel = (p) => relative(ROOT, p);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}
const files = walk(SITE);
const html = files.filter((f) => f.endsWith('.html'));
const read = (f) => readFileSync(f, 'utf8');

let failed = 0;
function report(name, problems) {
  if (problems.length) {
    failed++;
    console.log(`✗ ${name}`);
    for (const p of problems.slice(0, 40)) console.log(`    ${p}`);
    if (problems.length > 40) console.log(`    … and ${problems.length - 40} more`);
  } else {
    console.log(`✓ ${name}`);
  }
}

// 1) cache stamps --------------------------------------------------------------
{
  const stamps = new Set();
  for (const f of html) for (const m of read(f).matchAll(/\?v=(\d{8}-\d{4})/g)) stamps.add(m[1]);
  const problems = [];
  if (stamps.size !== 1) problems.push(`HTML carries ${stamps.size} different ?v= stamps: ${[...stamps].join(', ')} — run npm run bump`);
  const want = [...stamps][0];
  const sw = (read(join(SITE, 'sw.js')).match(/VERSION\s*=\s*'(\d{8}-\d{4})'/) || [])[1];
  if (sw !== want) problems.push(`site/sw.js VERSION is ${sw}, HTML is ${want}`);
  for (const js of ['site-nav.js', 'site-footer.js']) {
    const v = (read(join(SITE, 'assets/js', js)).match(/var V = '(\d{8}-\d{4})'/) || [])[1];
    if (v !== want) problems.push(`site/assets/js/${js} var V is ${v}, HTML is ${want}`);
  }
  report(`Cache stamps (${want || 'none'})`, problems);
}

// 2) subresource integrity for the vendored three.js -------------------------------
{
  const digest = 'sha384-' + createHash('sha384').update(readFileSync(join(SITE, 'assets/js/three.min.js'))).digest('base64');
  const problems = [];
  let tags = 0;
  for (const f of html) {
    for (const m of read(f).matchAll(/<script[^>]*three\.min\.js[^>]*>/g)) {
      tags++;
      const integ = (m[0].match(/integrity="([^"]+)"/) || [])[1];
      if (integ !== digest) problems.push(`${rel(f)}: ${integ ? 'integrity does not match the file' : 'no integrity attribute'}`);
    }
  }
  report(`Subresource integrity (${tags} three.js tags)`, problems);
}

// 3) local references -----------------------------------------------------------
{
  const problems = [];
  let n = 0;
  for (const f of html) {
    const src = read(f).replace(/<!--[\s\S]*?-->/g, '');
    for (const m of src.matchAll(/\s(href|src|srcset)="([^"]+)"/g)) {
      const urls = m[1] === 'srcset' ? m[2].split(',').map((s) => s.trim().split(/\s+/)[0]) : [m[2]];
      for (let u of urls) {
        u = u.replace(/&amp;/g, '&');
        if (/^(https?:|mailto:|tel:|data:|javascript:|#)/i.test(u)) continue;
        n++;
        const path = decodeURIComponent(u.split(/[?#]/)[0]);
        if (!path) continue;
        let target = path.startsWith('/') ? join(SITE, path) : join(dirname(f), path);
        target = normalize(target);
        if (existsSync(target) && statSync(target).isDirectory()) target = join(target, 'index.html');
        if (!target.startsWith(SITE)) problems.push(`${rel(f)}: ${u} points outside site/`);
        else if (!existsSync(target)) problems.push(`${rel(f)}: ${u} — missing`);
      }
    }
  }
  report(`Local links (${n} references)`, problems);
}

// 4) text edition parity -----------------------------------------------------------
{
  const r = spawnSync(process.execPath, [join(ROOT, 'scripts/text-parity.mjs')], { encoding: 'utf8' });
  const lines = (r.stdout || '').trim().split('\n');
  report(`Text edition (${(lines.find((l) => l.startsWith('text-parity:')) || '').replace('text-parity: ', '')})`,
    r.status === 0 ? [] : lines.filter((l) => /^(DRIFT|STALE)/.test(l)));
}

// 5) copy rules ------------------------------------------------------------------------
{
  const problems = [];
  for (const f of files.filter((f) => /\.(html|js|json|webmanifest|xml|txt)$/.test(f) && !/OFL-/.test(f))) {
    const s = read(f);
    if (/patent/i.test(s)) problems.push(`${rel(f)}: patent language (keep it off the site until an application is filed)`);
    if (f.endsWith('.html') && /href="#"/.test(s)) problems.push(`${rel(f)}: href="#" placeholder link`);
  }
  report('Copy rules (no patent claims, no placeholder links)', problems);
}

console.log(failed ? `\n${failed} check(s) failed.` : '\nAll checks passed.');
process.exit(failed ? 1 : 0);
