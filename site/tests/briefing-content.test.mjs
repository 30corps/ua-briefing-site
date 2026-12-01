import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const site = fileURLToPath(new URL('../', import.meta.url));

test('the production build validates briefing dates and renders only the body', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'briefing-content-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const project = join(root, 'site');
  const briefings = join(root, 'briefings');
  mkdirSync(project);
  mkdirSync(briefings);
  for (const file of ['astro.config.mjs', 'package.json', 'tsconfig.json', 'src']) {
    cpSync(join(site, file), join(project, file), { recursive: true });
  }

  const installedModules = join(site, 'node_modules');
  const fixtureModules = join(project, 'node_modules');
  mkdirSync(fixtureModules);
  // Keep the fixture's generated Astro and Vite caches inside the fixture.
  for (const name of readdirSync(installedModules).filter((entry) => !entry.startsWith('.'))) {
    symlinkSync(join(installedModules, name), join(fixtureModules, name), 'junction');
  }

  function build() {
    const result = spawnSync(process.execPath, [join(fixtureModules, 'astro/bin/astro.mjs'), 'build'], {
      cwd: project,
      encoding: 'utf8',
      env: { ...process.env, ASTRO_TELEMETRY_DISABLED: '1' },
    });
    if (result.error) throw result.error;
    return { status: result.status, output: result.stdout + result.stderr };
  }

  const path = join(briefings, '2026-03-02-am.md');
  const sample = `---
date: 2026-03-02
edition: am
warDay: 1468
openStories: Текст для наступного випуску
---

## Новина для читача
`;

  writeFileSync(path, sample);
  const valid = build();
  assert.equal(valid.status, 0, valid.output);
  const html = readFileSync(join(project, 'dist/index.html'), 'utf8');
  assert.match(html, /Новина для читача/);
  assert.doesNotMatch(html, /Текст для наступного випуску/);

  const wrongPath = join(briefings, '2026-03-02-AM.md');
  renameSync(path, wrongPath);
  const mismatch = build();
  assert.notEqual(mismatch.status, 0, mismatch.output);
  assert.match(mismatch.output, /file name does not match front matter/);
  renameSync(wrongPath, path);

  for (const date of ['2026-02-30', '2026-03-02T00:00:00Z']) {
    writeFileSync(path, sample.replace('2026-03-02', date));
    const invalid = build();
    assert.notEqual(invalid.status, 0, `Expected the build to reject ${date}\n${invalid.output}`);
    assert.match(invalid.output, /date must be a valid YYYY-MM-DD calendar date/);
  }
});
