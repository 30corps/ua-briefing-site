import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const hooks = process.env.BRIEFING_HOOKS_REPO
  ? resolve(process.env.BRIEFING_HOOKS_REPO, '.githooks')
  : fileURLToPath(new URL('.', import.meta.url));
const author = 'panas259 <322727243+panas259@users.noreply.github.com>';
const githubCommitter = 'GitHub <noreply@github.com>';
const publicRepo = existsSync(join(hooks, 'check-public.mjs')) || !process.env.BRIEFING_HOOKS_REPO;

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'briefing-hooks-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
  Object.assign(env, { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' });
  const run = (command, args, options) => spawnSync(command, args, { cwd, env, encoding: 'utf8', ...options });
  const git = (args, input) => {
    const result = run('git', args, { input });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trimEnd();
  };
  git(['init', '--quiet', '--object-format=sha1']);
  git(['config', 'user.name', 'panas259']);
  git(['config', 'user.email', '322727243+panas259@users.noreply.github.com']);
  const hook = (name, input, overrides) => run(join(hooks, name), [], { input, env: { ...env, ...overrides } });
  const tree = (path, content) => {
    const blob = git(['hash-object', '-w', '--stdin'], content);
    return git(['mktree'], `100644 blob ${blob}\t${path}\n`);
  };
  const commit = (treeId, parent, identity = author, committer = author) => git(['hash-object', '-w', '-t', 'commit', '--stdin'], [
    `tree ${treeId}`,
    ...(parent ? [`parent ${parent}`] : []),
    `author ${identity} 1704067200 +0000`,
    `committer ${committer} 1704067200 +0000`,
    '',
    'Disposable fixture',
    '',
  ].join('\n'));
  return { git, hook, tree, commit };
}

function syntheticCredential() {
  return ['ghp', randomBytes(18).toString('hex')].join('_');
}

function update(local, remote = '0'.repeat(40), branch = 'trial') {
  return `refs/heads/${branch} ${local} refs/heads/${branch} ${remote}\n`;
}

test('pre-commit rejects an overridden author even with the approved local config', (t) => {
  const { hook } = fixture(t);
  const rejected = hook('pre-commit', undefined, { GIT_AUTHOR_EMAIL: 'unapproved@example.test' });
  assert.equal(rejected.status, 1, rejected.error?.message ?? rejected.stderr);
  assert.match(rejected.stderr, /Commit author must be/);
  assert.ok(!rejected.stderr.includes('unapproved@example.test'));
});

test('pre-commit rejects a synthetic secret in the index and redacts it', (t) => {
  const { git, hook, tree } = fixture(t);
  const credential = syntheticCredential();
  git(['read-tree', tree('README.md', `token=${credential}\n`)]);
  const rejected = hook('pre-commit');
  assert.equal(rejected.status, 1, rejected.stderr);
  assert.match(rejected.stderr, /Gitleaks rejected/);
  assert.ok(!rejected.stderr.includes(credential));
  assert.ok(!rejected.stdout.includes(credential));
});

test('pre-commit uses the default rules and rejects inline Gitleaks overrides', (t) => {
  const { git, hook, tree } = fixture(t);
  const credential = syntheticCredential();
  const directive = ['gitleaks', 'allow'].join(':');
  git(['read-tree', tree('README.md', `token=${credential} # ${directive}\n`)]);
  const rejected = hook('pre-commit', undefined, { GITLEAKS_CONFIG: '/dev/null' });
  assert.equal(rejected.status, 1, rejected.stderr);
  assert.match(rejected.stderr, /Gitleaks rejected/);
  assert.ok(!rejected.stderr.includes(credential));
});

test('pre-push rejects a secret that was committed and then removed', (t) => {
  const { hook, tree, commit } = fixture(t);
  const safe = tree('README.md', 'Public title\n');
  const base = commit(safe);
  const credential = syntheticCredential();
  const leaked = commit(tree('README.md', `token=${credential}\n`), base);
  const removed = commit(safe, leaked);
  const rejected = hook('pre-push', update(removed, base));
  assert.equal(rejected.status, 1, rejected.error?.message ?? rejected.stderr);
  assert.match(rejected.stderr, /Gitleaks rejected the outgoing commits/);
  assert.ok(!rejected.stderr.includes(credential));
  assert.ok(!rejected.stdout.includes(credential));
});

test('public pre-commit rejects a staged path outside the site and archive', { skip: !publicRepo }, (t) => {
  const { git, hook, tree } = fixture(t);
  git(['read-tree', tree('internal-draft.md', 'Fixture\n')]);
  const rejected = hook('pre-commit');
  assert.equal(rejected.status, 1, rejected.stderr);
  assert.match(rejected.stderr, /Public upload path is not allowed: "internal-draft\.md"/);
});

test('public pre-push checks every PR-branch snapshot for private markers', { skip: !publicRepo }, (t) => {
  const { hook, tree, commit } = fixture(t);
  const marker = ['claude.ai', 'artifact', 'disposable-fixture'].join('/');
  const safe = tree('README.md', 'Public title\n');
  const base = commit(safe);
  const privateDraft = commit(tree('README.md', `${marker}\n`), base);
  const sanitized = commit(safe, privateDraft);
  const rejected = hook('pre-push', update(sanitized, undefined, 'review/sample'));
  assert.equal(rejected.status, 1, rejected.stderr);
  assert.match(rejected.stderr, /Public upload contains a private-content marker.*README\.md/);
  assert.ok(!rejected.stderr.includes(marker));
});

test('pre-push rejects an outgoing commit authored with another identity', (t) => {
  const { hook, tree, commit } = fixture(t);
  const safe = tree('README.md', 'Public title\n');
  const base = commit(safe);
  const wrongAuthor = commit(safe, base, 'Fixture <unapproved@example.test>');
  const rejected = hook('pre-push', update(wrongAuthor, base));
  assert.equal(rejected.status, 1, rejected.stderr);
  assert.match(rejected.stderr, /Commit author must be/);
  assert.ok(!rejected.stderr.includes('unapproved@example.test'));
});

test('both hooks reject commits that would expose an unapproved committer address', (t) => {
  const { hook, tree, commit } = fixture(t);
  const email = 'unapproved-committer@example.test';
  const preCommit = hook('pre-commit', undefined, { GIT_COMMITTER_EMAIL: email });
  assert.equal(preCommit.status, 1, preCommit.stderr);
  assert.match(preCommit.stderr, /Committer must be/);
  assert.ok(!preCommit.stderr.includes(email));

  const safe = tree('README.md', 'Public title\n');
  const base = commit(safe);
  const wrongCommitter = commit(safe, base, author, `Fixture <${email}>`);
  const prePush = hook('pre-push', update(wrongCommitter, base));
  assert.equal(prePush.status, 1, prePush.stderr);
  assert.match(prePush.stderr, /Committer must be/);
  assert.ok(!prePush.stderr.includes(email));
});

test('both hooks accept an approved author and clean content, including a new PR branch', (t) => {
  const { git, hook, tree, commit } = fixture(t);
  const safe = tree('README.md', 'Public title\n');
  git(['read-tree', safe]);
  const preCommit = hook('pre-commit');
  assert.equal(preCommit.status, 0, preCommit.stderr);
  const prePush = hook('pre-push', update(commit(safe, null, author, githubCommitter), undefined, 'review/sample'));
  assert.equal(prePush.status, 0, prePush.stderr);
});
