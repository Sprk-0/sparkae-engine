// The repository root contains a separate, locally runnable reference build.
// Never copy whole directories into the public site.
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../', import.meta.url));
export const output = join(root, 'site-dist');
const files = new Map();
function source(name) {
  let path = root;
  for (const part of name.split('/')) {
    path = join(path, part);
    assert(!lstatSync(path).isSymbolicLink(), 'Symlink in ' + name);
  }
  return readFileSync(path);
}
const hash = (data, format = 'hex') => createHash('sha256').update(data).digest(format);
const sample = 'demo-standalone.html';
const pins = {
  'demo-standalone.html': '23e057526401a91a6a63752c1ba9f3f4b159fb7b8865f0a45e861b63a9b0245c',
  'lantern-findings.csv': 'd6884b7a041a18782de88f8ff1761381e7176467b58ba76900f51f24a76f3064',
  'lantern-review.txt': 'ff0dd5123a293261f1a79f08ef6daceb029ede9162bea4afba5c3ae109f96da9'
};
for (const [name, digest] of Object.entries(pins)) {
  const text = source('website/' + name).toString().replace(/\r\n/g, '\n');
  const content = name.endsWith('.csv') ? text.replace(/\n/g, '\r\n') : text;
  assert.equal(hash(content), digest, 'Unexpected sample change in ' + name);
  files.set(name, content);
}

const pages = ['index', 'assessors', 'integrations', 'privacy', 'terms', 'status', '404'];
for (const page of pages) {
  const name = page + '.html';
  const html = source('website/' + name).toString().replace(/\r\n/g, '\n');
  assert.doesNotMatch(html, /<iframe|<object|<embed|\son\w+\s*=|javascript:|type=["']?file\b|sourceMappingURL|demo-(?:engine|exports|standalone-catalog)|\.wasm\b/i);
  const scripts = html.match(/<script\b/gi) || [];
  assert.equal(scripts.length, page === 'status' ? 1 : 0, name);
  assert.equal((html.match(/<form\b/gi) || []).length, page === 'index' ? 1 : 0, name);
  files.set(name, html);
}
assert.match(files.get('index.html'), /<form [^>]*name="fit-call"[^>]*data-netlify="true"[^>]*netlify-honeypot="website"/);

for (const name of ['LICENSE', 'NOTICE', 'ae-editorial.css',
  'static/fonts/Fraunces-Italic-VariableFont.woff2', 'static/fonts/Fraunces-VariableFont.woff2',
  'static/fonts/IBMPlexMono-Medium.woff2', 'static/fonts/IBMPlexMono-Regular.woff2',
  'static/fonts/IBMPlexMono-SemiBold.woff2', 'static/fonts/IBMPlexSans-VariableFont.woff2',
  'static/fonts/OFL-Fraunces.txt', 'static/fonts/OFL-IBM-Plex.txt']) {
  files.set(name, source(name));
}
const { published_at, components, incidents, maintenance } = JSON.parse(source('status-data.json'));
files.set('status-data.json', JSON.stringify({ published_at, components, incidents, maintenance }) + '\n');
files.set('robots.txt', 'User-agent: *\nAllow: /\nDisallow: /404.html\n\nSitemap: https://sparkae.ai/sitemap.xml\n');
const urls = ['', 'assessors.html', 'integrations.html', 'terms.html', 'privacy.html'];
files.set('sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  urls.map(path => '  <url><loc>https://sparkae.ai/' + path + '</loc></url>').join('\n') + '\n</urlset>\n');

const hostRules = [
  '/*',
  '  X-Frame-Options: DENY',
  '  X-Content-Type-Options: nosniff',
  '  Referrer-Policy: strict-origin-when-cross-origin',
  '  Permissions-Policy: geolocation=(), microphone=(), camera=(), payment=(), usb=()',
  '  Strict-Transport-Security: max-age=31536000',
  '/static/fonts/*',
  '  Cache-Control: public, max-age=31536000, immutable',
  '/ae-editorial.css',
  '  Cache-Control: public, max-age=0, must-revalidate'
];
// Netlify combines matching rules. Give each route exactly one policy.
const statusCode = files.get('status.html').match(/<script>([\s\S]*?)<\/script>/)[1];
const statusHash = 'sha256-' + hash(statusCode, 'base64');
assert.equal(statusHash, 'sha256-c+gni4v7G3ybbLK1cVXA8zwynRkYOUJSt34+BSsKYtw=', 'Review changes to status script');
for (const name of [...pages, 'demo-standalone']) {
  const isStatus = name === 'status';
  const script = isStatus ? "'" + statusHash + "'" : "'none'";
  const connect = isStatus ? "'self'" : "'none'";
  const form = name === 'index' ? "'self'" : "'none'";
  const policy = name + '.html' === sample
    ? files.get(sample).match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1] + "; frame-ancestors 'none'"
    : "default-src 'self'; script-src " + script + "; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src " +
      connect + "; frame-ancestors 'none'; base-uri 'none'; form-action " + form + "; object-src 'none'; worker-src 'none'; frame-src 'none'";
  const routes = ['/' + name, '/' + name + '.html'];
  if (name === 'index') routes.push('/');
  for (const route of routes) {
    hostRules.push(route, '  Content-Security-Policy: ' + policy, '  Cache-Control: public, max-age=0, must-revalidate');
  }
}
for (const name of Object.keys(pins).filter(name => name !== sample)) {
  hostRules.push('/' + name, '  Content-Disposition: attachment; filename="' + name + '"',
    "  Content-Security-Policy: default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    '  Cache-Control: public, max-age=0, must-revalidate');
}
files.set('_headers', hostRules.join('\n') + '\n');
files.set('_redirects', [
  '/demo /demo-standalone.html 301!',
  '/demo.html /demo-standalone.html 301!',
  '/demo-20x /demo-standalone.html 301!',
  '/demo-20x.html /demo-standalone.html 301!',
  '/3pao /assessors.html 301!',
  '/3pao.html /assessors.html 301!'
].join('\n') + '\n');

const staging = output + '.tmp';
rmSync(staging, { recursive: true, force: true });
for (const [name, content] of files) {
  const file = join(staging, name);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}
rmSync(output, { recursive: true, force: true });
renameSync(staging, output);
export const publicFiles = [...files.keys()].filter(name => !name.startsWith('_'));
console.log('Staged ' + publicFiles.length + ' public files and two host configuration files.');
