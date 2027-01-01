#!/usr/bin/env node
// Verify the staged website against production or a deployment preview.
// Requests are read-only. Never submit the fit-call form.
import { output, publicFiles } from '../website/build.mjs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== '--site')) throw Error('Expected --site <origin>');
const site = new URL(args[1] || 'https://sparkae.ai');
const staged = name => readFileSync(join(output, name));

const HOST_MAY_REWRITE_FORMS = 'index.html';
const NETLIFY_FORM_ATTRS = ['data-netlify', 'netlify-honeypot'];
const FORM_OPEN_RE = /<form\b[^>]*>/gi;

const attrsOf = (tag) => {
  const attrs = new Map();
  const body = tag.replace(/^<\s*form/i, '').replace(/\/?>$/, '');
  const re = /([A-Za-z_:][-\w:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>`=]+)))?/g;
  for (const m of body.matchAll(re)) attrs.set(m[1].toLowerCase(), m[2] ?? m[3] ?? m[4] ?? '');
  return attrs;
};

// How many form tags the host re-serialised, when that rewrite is the ONLY
// difference between the tree and the wire -- and null when it is anything
// else, including when there is no difference at all, so the callers keep
// their own equality check for the ordinary case.
const netlifyFormRewrite = (f, tree, wire) => {
  if (f !== HOST_MAY_REWRITE_FORMS) return null;
  const a = tree.toString('utf8');
  const b = wire.toString('utf8');
  const here = a.match(FORM_OPEN_RE) || [];
  const there = b.match(FORM_OPEN_RE) || [];
  if (!here.length || here.length !== there.length) return null;
  let rewritten = 0;
  for (let i = 0; i < here.length; i++) {
    if (here[i] === there[i]) continue;
    const mine = attrsOf(here[i]);
    const theirs = attrsOf(there[i]);
    if (mine.get('data-netlify') !== 'true') return null;
    for (const attr of NETLIFY_FORM_ATTRS) mine.delete(attr);
    if (mine.size !== theirs.size) return null;
    for (const [k, v] of mine) if (theirs.get(k) !== v) return null;
    rewritten++;
  }
  if (!rewritten) return null;
  // Whatever those tags did, every byte outside them has to be identical.
  // Splitting on a capture-free regex drops the tags and keeps the gaps.
  const gapsA = a.split(FORM_OPEN_RE);
  const gapsB = b.split(FORM_OPEN_RE);
  if (gapsA.length !== gapsB.length) return null;
  for (let i = 0; i < gapsA.length; i++) if (gapsA[i] !== gapsB[i]) return null;
  return rewritten;
};

const policies = new Map();
let route;
for (const line of staged('_headers').toString().split('\n')) {
  if (line.startsWith('/')) route = line;
  const csp = line.match(/^  Content-Security-Policy: (.+)$/);
  if (csp) policies.set(route, csp[1]);
}

const jobs = [];
function check(path, verify) {
  jobs.push(async () => {
    for (let i = 0; i < 3; i++) {
      try {
        const res = await fetch(new URL(path, site), {
          signal: AbortSignal.timeout(25000), redirect: 'manual', cache: 'no-store'
        });
        const bytes = Buffer.from(await res.arrayBuffer());
        verify(res, bytes);
        console.log('ok', res.status, path);
        return;
      } catch (error) {
        if (i === 2 || error.code === 'ERR_ASSERTION') throw Error(path + ' ' + error.message);
        await new Promise(resolve => setTimeout(resolve, 1000 * (i + 1)));
      }
    }
  });
}
function compare(path, name) {
  check(path, (res, bytes) => {
    assert.equal(res.status, 200);
    const want = staged(name);
    assert(want.equals(bytes) || netlifyFormRewrite(name, want, bytes), 'different response body');
    if (name.endsWith('.html') || name.startsWith('lantern-')) {
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(res.headers.get('x-frame-options'), 'DENY');
      assert(policies.has(path), 'missing local policy');
      assert.equal(res.headers.get('content-security-policy'), policies.get(path));
    }
    if (name.startsWith('lantern-')) {
      assert.match(res.headers.get('content-disposition') || '', /^attachment\b/i);
    }
  });
}

for (const name of publicFiles) {
  compare('/' + name, name);
  if (name.endsWith('.html')) compare('/' + name.slice(0, -5), name);
}
compare('/', 'index.html');
for (const line of staged('_redirects').toString().trim().split('\n')) {
  const [from, to, code] = line.split(/\s+/);
  check(from, res => {
    assert.equal(res.status, Number.parseInt(code, 10));
    assert.equal(new URL(res.headers.get('location'), site).href, new URL(to, site).href);
  });
}

// These belonged to the repository-root deployment or are build inputs.
for (const path of [
  'demo-engine.js', 'demo-exports.js', 'demo-standalone-catalog.js',
  'demo-engine.js.map', 'demo-exports.js.map', 'demo-standalone-catalog.js.map',
  'tests/benchmark/cases.json', 'tests/benchmark/results.json', 'tests/check.mjs',
  'tests/check_published.mjs', 'README.md', 'CHANGELOG.md', 'static/og-card.png',
  'static/og-card.src.html', 'static/og-card.src', 'netlify.toml', '_headers', '_redirects',
  'website/index.html', 'website/build.mjs', 'website/demo-standalone.html'
]) check('/' + path, res => assert.equal(res.status, 404));

const count = jobs.length;
const errors = [];
await Promise.all(Array.from({ length: 5 }, async () => {
  while (jobs.length) {
    try { await jobs.shift()(); }
    catch (error) { errors.push(error.message); }
  }
}));
for (const error of errors) console.error('FAIL', error);
console.log(count - errors.length + '/' + count + ' website checks passed on ' + site.origin);
if (errors.length) process.exitCode = 1;
