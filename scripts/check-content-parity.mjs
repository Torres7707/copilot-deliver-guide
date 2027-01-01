#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS_DIR = path.join(ROOT, 'src', 'content', 'docs');
const LANGS = ['en', 'zh'];
const EXPECTED_CHAPTERS = [
  'what-is',
  'quickstart',
  'write-a-spec',
  'vscode-agent-ui',
  'auto-runner',
  'verifier-handoff',
  'trust-boundaries',
  'troubleshooting',
];
const EXPECTED_ORDERS = EXPECTED_CHAPTERS.map((_, index) => index + 1);

const errors = [];

function fail(message) {
  errors.push(message);
}

function listMarkdownFiles(dir, prefix = '') {
  if (!fs.existsSync(dir)) {
    return [];
  }
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...listMarkdownFiles(full, rel));
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      files.push({ rel, full });
    }
  }
  return files;
}

function parseFrontmatter(source) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(source);
  if (!match) {
    return null;
  }
  const block = match[1];
  const orderMatch = /^order:\s*(.*?)\s*$/m.exec(block);
  const chapterMatch = /^chapter:\s*(.*?)\s*$/m.exec(block);
  const orderRaw = orderMatch ? orderMatch[1].replace(/^(['"])(.*)\1$/, '$2') : null;
  const chapterRaw = chapterMatch
    ? chapterMatch[1].replace(/^(['"])(.*)\1$/, '$2')
    : null;
  return {
    orderRaw,
    chapterRaw,
    order: orderRaw !== null && /^-?\d+$/.test(orderRaw) ? Number(orderRaw) : null,
  };
}

function loadLang(lang) {
  const langDir = path.join(DOCS_DIR, lang);
  if (!fs.existsSync(langDir)) {
    fail(`${lang}/ directory is missing: ${path.relative(ROOT, langDir)}`);
    return [];
  }
  const entries = [];
  for (const file of listMarkdownFiles(langDir)) {
    const slug = file.rel.replace(/\.md$/, '');
    const source = fs.readFileSync(file.full, 'utf8');
    const frontmatter = parseFrontmatter(source);
    const location = `${lang}/${file.rel}`;
    if (!frontmatter) {
      fail(`${location}: missing frontmatter block`);
      continue;
    }
    if (frontmatter.orderRaw === null) {
      fail(`${location}: missing frontmatter field "order"`);
    } else if (frontmatter.order === null) {
      fail(`${location}: "order" must be an integer, got "${frontmatter.orderRaw}"`);
    }
    if (!frontmatter.chapterRaw) {
      fail(`${location}: missing or empty frontmatter field "chapter"`);
    }
    entries.push({
      lang,
      location,
      slug,
      order: frontmatter.order,
      chapter: frontmatter.chapterRaw,
    });
  }
  return entries;
}

function checkLang(lang, entries) {
  const seenChapters = new Map();
  const seenSlugs = new Map();
  const seenOrders = new Map();

  for (const entry of entries) {
    if (entry.chapter) {
      if (!EXPECTED_CHAPTERS.includes(entry.chapter)) {
        fail(
          `${entry.location}: unexpected chapter "${entry.chapter}" (expected one of ${EXPECTED_CHAPTERS.join(', ')})`
        );
      } else if (seenChapters.has(entry.chapter)) {
        fail(
          `${entry.location}: duplicate chapter "${entry.chapter}" (also in ${seenChapters.get(entry.chapter)})`
        );
      } else {
        seenChapters.set(entry.chapter, entry.location);
      }
    }

    if (seenSlugs.has(entry.slug)) {
      fail(`${lang}/: duplicate slug "${entry.slug}" (${seenSlugs.get(entry.slug)} and ${entry.location})`);
    } else {
      seenSlugs.set(entry.slug, entry.location);
    }

    if (entry.order !== null) {
      if (!EXPECTED_ORDERS.includes(entry.order)) {
        fail(`${entry.location}: order ${entry.order} is outside 1-${EXPECTED_CHAPTERS.length}`);
      } else if (seenOrders.has(entry.order)) {
        fail(
          `${entry.location}: duplicate order ${entry.order} (also in ${seenOrders.get(entry.order)})`
        );
      } else {
        seenOrders.set(entry.order, entry.location);
      }
    }
  }

  for (const chapter of EXPECTED_CHAPTERS) {
    if (!seenChapters.has(chapter)) {
      fail(`${lang}/: missing chapter "${chapter}"`);
    }
  }
  for (const order of EXPECTED_ORDERS) {
    if (!seenOrders.has(order)) {
      fail(`${lang}/: missing chapter with order ${order}`);
    }
  }

  const expectedCount = EXPECTED_CHAPTERS.length;
  if (entries.length !== expectedCount) {
    fail(`${lang}/: expected exactly ${expectedCount} markdown chapters, found ${entries.length}`);
  }
}

const byLang = Object.fromEntries(LANGS.map((lang) => [lang, loadLang(lang)]));
for (const lang of LANGS) {
  checkLang(lang, byLang[lang]);
}

for (const lang of LANGS) {
  const other = lang === 'en' ? 'zh' : 'en';
  if (lang > other) continue;

  const aByChapter = new Map(
    byLang[lang].filter((entry) => entry.chapter).map((entry) => [entry.chapter, entry])
  );
  const bByChapter = new Map(
    byLang[other].filter((entry) => entry.chapter).map((entry) => [entry.chapter, entry])
  );

  for (const chapter of EXPECTED_CHAPTERS) {
    const a = aByChapter.get(chapter);
    const b = bByChapter.get(chapter);
    if (!a || !b) {
      continue;
    }
    if (a.slug !== b.slug) {
      fail(
        `slug mismatch for chapter "${chapter}": ${lang}/${a.slug}.md vs ${other}/${b.slug}.md`
      );
    }
    if (a.order !== b.order) {
      fail(
        `order mismatch for chapter "${chapter}": ${a.location} has ${a.order}, ${b.location} has ${b.order}`
      );
    }
    if (a.order !== EXPECTED_CHAPTERS.indexOf(chapter) + 1) {
      fail(
        `${a.location}: chapter "${chapter}" should have order ${EXPECTED_CHAPTERS.indexOf(chapter) + 1}, found ${a.order} (${b.location} has ${b.order})`
      );
    }
  }

  const aSlugs = new Set(byLang[lang].map((entry) => entry.slug));
  const bSlugs = new Set(byLang[other].map((entry) => entry.slug));
  for (const slug of aSlugs) {
    if (!bSlugs.has(slug)) {
      fail(`slug "${slug}" exists in ${lang}/ but is missing in ${other}/`);
    }
  }
  for (const slug of bSlugs) {
    if (!aSlugs.has(slug)) {
      fail(`slug "${slug}" exists in ${other}/ but is missing in ${lang}/`);
    }
  }
}

if (errors.length > 0) {
  console.error(`[check-content-parity] FAILED with ${errors.length} problem(s):`);
  for (const error of errors) {
    console.error(`  - ${error}`);
  }
  process.exit(1);
}

const count = byLang.en.length;
console.log(
  `[check-content-parity] OK: en/ and zh/ each have ${count} chapters with matching chapters, orders 1-${EXPECTED_CHAPTERS.length}, and slugs.`
);
