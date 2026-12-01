import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const archive = new URL('../../briefings/', import.meta.url);
const dist = new URL('../dist/', import.meta.url);
// ISO dates sort chronologically, and pm follows am on the same day.
const latest = readdirSync(archive).filter((name) => name.endsWith('.md')).sort().at(-1);
const home = readFileSync(new URL('index.html', dist), 'utf8');

if (latest) {
  const id = latest.slice(0, -'.md'.length);
  const permalink = `briefings/${id}/`;
  assert.ok(home.includes(`href="/ua-briefing-site/${permalink}"`), `Missing homepage link to ${id}`);

  // Compare the reader-visible edition across the two routes, ignoring markup attributes.
  function articleText(html) {
    const article = html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/)?.[1];
    assert.ok(article, 'Missing briefing article');
    return article.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  const detail = readFileSync(new URL(`${permalink}index.html`, dist), 'utf8');
  assert.equal(articleText(home), articleText(detail), `Homepage must show the latest briefing (${id})`);
} else {
  assert.match(home, /Брифінгів поки немає/);
}
