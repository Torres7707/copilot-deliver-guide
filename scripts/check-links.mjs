#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', '.astro', '.orca']);
const SUPPORTED_LANGS = new Set(['en', 'zh']);

function readBase() {
  const configPath = path.join(ROOT, 'astro.config.mjs');
  try {
    const config = fs.readFileSync(configPath, 'utf8');
    const match = /\bbase\s*:\s*(['"])(.*?)\1/.exec(config);
    if (match && match[2]) {
      return match[2].replace(/\/$/, '') || '/';
    }
  } catch {
    // Fall through to the default base below.
  }
  return '';
}

const BASE = readBase();
const errors = [];
const stats = { files: 0, links: 0, site: 0, local: 0, external: 0 };

function fail(file, line, target, reason) {
  errors.push(`${path.relative(ROOT, file)}:${line} -> ${target} (${reason})`);
}

function walkMarkdown(dir, files = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walkMarkdown(path.join(dir, entry.name), files);
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      files.push(path.join(dir, entry.name));
    }
  }
  return files;
}

function stripCode(source) {
  const lines = source.split(/\r?\n/);
  const kept = [];
  let fence = null;
  for (const line of lines) {
    const fenceMatch = /^\s*(```+|~~~+)/.exec(line);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      if (!fence) {
        fence = marker;
        kept.push('');
        continue;
      }
      if (fence === marker) {
        fence = null;
        kept.push('');
        continue;
      }
    }
    kept.push(fence ? '' : line);
  }
  return kept.join('\n').replace(/`[^`\n]*`/g, '');
}

function extractLinks(source) {
  const cleaned = stripCode(source);
  const links = [];
  const add = (index, raw) => {
    const line = cleaned.slice(0, index).split('\n').length;
    links.push({ line, target: raw.trim() });
  };

  const inline = /!?\[[^\]]*\]\(\s*(<[^>]*>|[^)\s]+)(?:\s+["'][^"']*["'])?\s*\)/g;
  for (const match of cleaned.matchAll(inline)) {
    let target = match[1];
    if (target.startsWith('<') && target.endsWith('>')) {
      target = target.slice(1, -1);
    }
    add(match.index, target);
  }

  const reference = /^\s{0,3}\[[^\]]+\]:\s*(<[^>]*>|\S+)/gm;
  for (const match of cleaned.matchAll(reference)) {
    let target = match[1];
    if (target.startsWith('<') && target.endsWith('>')) {
      target = target.slice(1, -1);
    }
    add(match.index, target);
  }

  const autolink = /<((?:https?:\/\/|mailto:)[^>\s]+)>/g;
  for (const match of cleaned.matchAll(autolink)) {
    add(match.index, match[1]);
  }

  const htmlHref = /\bhref\s*=\s*["']([^"']+)["']/g;
  for (const match of cleaned.matchAll(htmlHref)) {
    add(match.index, match[1]);
  }

  return links;
}

function validateExternal(file, line, target, raw) {
  stats.external += 1;
  let url;
  try {
    url = new URL(target);
  } catch {
    fail(file, line, target, 'malformed external URL');
    return;
  }

  if (url.protocol === 'http:' || url.protocol === 'https:') {
    if (!url.hostname || !url.hostname.includes('.')) {
      fail(file, line, target, 'invalid external URL host');
      return;
    }
    if (url.protocol !== 'https:') {
      fail(file, line, target, 'external link must use https');
      return;
    }
    if (url.hostname === 'github.com' || url.hostname === 'www.github.com') {
      const parts = url.pathname.split('/').filter(Boolean);
      if (parts.length < 2) {
        fail(file, line, target, 'GitHub URL must include owner and repository');
        return;
      }
      if (!parts.slice(0, 2).every((part) => /^[A-Za-z0-9_.-]+$/.test(part))) {
        fail(file, line, target, 'malformed GitHub owner or repository segment');
        return;
      }
      if (raw.includes(' ')) {
        fail(file, line, target, 'GitHub URL contains whitespace');
        return;
      }
    }
    return;
  }

  if (url.protocol === 'mailto:') {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(url.pathname)) {
      fail(file, line, target, 'malformed mailto link');
    }
    return;
  }

  fail(file, line, target, `unsupported link scheme "${url.protocol}"`);
}

function validateSitePath(file, line, target, rawTarget) {
  stats.site += 1;
  let pathPart = rawTarget.split('#')[0].split('?')[0];
  try {
    pathPart = decodeURIComponent(pathPart);
  } catch {
    fail(file, line, target, 'invalid percent-encoding');
    return;
  }

  let rel = pathPart;
  const hasBase = BASE && BASE !== '/' && (rel === BASE || rel.startsWith(`${BASE}/`));
  if (BASE && BASE !== '/' && !hasBase) {
    fail(file, line, target, `site link is outside configured base "${BASE}"`);
    return;
  }
  if (hasBase) {
    rel = rel.slice(BASE.length);
  }

  const trimmed = rel.replace(/^\/+/, '').replace(/\/+$/, '');

  if (trimmed === '') {
    if (!fs.existsSync(path.join(ROOT, 'src', 'pages', 'index.astro'))) {
      fail(file, line, target, 'home page src/pages/index.astro not found');
    }
    return;
  }

  const segments = trimmed.split('/');
  const [lang, ...rest] = segments;

  if (SUPPORTED_LANGS.has(lang)) {
    if (rest.length === 0) {
      if (!fs.existsSync(path.join(ROOT, 'src', 'pages', '[lang]', 'index.astro'))) {
        fail(file, line, target, 'language index route src/pages/[lang]/index.astro not found');
      }
      return;
    }
    const slug = rest.join('/');
    const contentFile = path.join(ROOT, 'src', 'content', 'docs', lang, `${slug}.md`);
    if (!fs.existsSync(contentFile)) {
      fail(
        file,
        line,
        target,
        `content file src/content/docs/${lang}/${slug}.md not found`
      );
      return;
    }
    return;
  }

  const publicFile = path.join(ROOT, 'public', trimmed);
  if (fs.existsSync(publicFile)) {
    return;
  }

  fail(file, line, target, `no route matches site path "${trimmed}"`);
}

function validateLocal(file, line, target, rawTarget) {
  stats.local += 1;
  let pathPart = rawTarget.split('#')[0].split('?')[0];
  if (pathPart === '') {
    return;
  }
  try {
    pathPart = decodeURIComponent(pathPart);
  } catch {
    fail(file, line, target, 'invalid percent-encoding');
    return;
  }

  if (pathPart.startsWith('/')) {
    validateSitePath(file, line, target, rawTarget);
    return;
  }

  const resolved = path.resolve(path.dirname(file), pathPart);
  if (fs.existsSync(resolved)) {
    return;
  }
  if (!pathPart.endsWith('.md') && fs.existsSync(`${resolved}.md`)) {
    return;
  }
  fail(file, line, target, `relative target ${path.relative(ROOT, resolved)} not found`);
}

const files = walkMarkdown(ROOT);
for (const file of files) {
  stats.files += 1;
  const source = fs.readFileSync(file, 'utf8');
  for (const link of extractLinks(source)) {
    const target = link.target;
    if (!target) continue;
    stats.links += 1;

    if (target.startsWith('#')) {
      const hash = target.slice(1);
      if (!hash) {
        fail(file, link.line, target, 'empty anchor link');
      }
      continue;
    }

    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(target)) {
      validateExternal(file, link.line, target, target);
      continue;
    }

    if (target.startsWith('//')) {
      validateExternal(file, link.line, `https:${target}`, target);
      continue;
    }

    if (target.startsWith('/')) {
      validateSitePath(file, link.line, target, target);
      continue;
    }

    validateLocal(file, link.line, target, target);
  }
}

if (errors.length > 0) {
  console.error(`[check-links] FAILED with ${errors.length} problem(s):`);
  for (const error of errors) {
    console.error(`  - ${error}`);
  }
  process.exit(1);
}

console.log(
  `[check-links] OK: scanned ${stats.files} markdown files and ${stats.links} links (${stats.site} site, ${stats.local} relative, ${stats.external} external); no dead links.`
);
