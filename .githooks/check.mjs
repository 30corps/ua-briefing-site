import { spawnSync } from 'node:child_process';
import { lstatSync, readFileSync } from 'node:fs';
import { checkPublic } from './check-public.mjs';

const approvedIdentity = 'panas259 <322727243+panas259@users.noreply.github.com>';
const githubCommitter = 'GitHub <noreply@github.com>';

function git(args, allowedStatuses = [0]) {
  const result = spawnSync('git', args, { encoding: 'utf8' });
  if (!allowedStatuses.includes(result.status)) {
    throw new Error(`Git ${args[0]} failed during verification. ${result.error?.message ?? result.stderr.trim()}`);
  }
  return result.stdout;
}

function checkIdentity(role, identity) {
  if (identity !== approvedIdentity) {
    throw new Error(`${role} must be ${approvedIdentity}.`);
  }
}

function effectiveIdentity(variable) {
  return git(['var', variable]).trimEnd().replace(/ \d+ [+-]\d{4}$/, '');
}

function scanSecrets(scope, options) {
  if (lstatSync('.gitleaksignore', { throwIfNoEntry: false })) {
    throw new Error('Remove .gitleaksignore from the repository root. These hooks use the default Gitleaks rules.');
  }
  const result = spawnSync('gitleaks', [
    'git', '--no-banner', '--log-level=warn', '--redact=100', '--exit-code=23',
    '--ignore-gitleaks-allow', ...options,
  ], {
    env: { ...process.env, GITLEAKS_CONFIG: '', GITLEAKS_CONFIG_TOML: '[extend]\nuseDefault = true' },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  if (result.error?.code === 'ENOENT') {
    throw new Error('Gitleaks is required. Install it with brew install gitleaks.');
  }
  if (result.status === 23) {
    throw new Error(`Gitleaks rejected ${scope}. Remove the suspected credential before continuing.`);
  }
  if (result.status !== 0) {
    throw new Error(`Gitleaks could not scan ${scope}.`);
  }
}

function checkPush(input) {
  const inspected = new Set();
  const ranges = new Set();
  const objectId = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
  for (const line of input.trim().split('\n').filter(Boolean)) {
    const fields = line.split(/\s+/);
    const [, local, , remote] = fields;
    if (fields.length !== 4 || !objectId.test(local) || !objectId.test(remote)) {
      throw new Error('Git supplied an invalid pre-push record.');
    }
    if (/^0+$/.test(local)) continue;

    const tip = git(['rev-parse', '--verify', `${local}^{commit}`]).trim();
    const range = /^0+$/.test(remote) ? tip : `${remote}..${tip}`;
    ranges.add(range);
  }

  for (const range of ranges) {
    const commits = git(['rev-list', '--reverse', range]).trim().split('\n').filter(Boolean);
    for (const commit of commits) {
      if (inspected.has(commit)) continue;
      const [author, committer] = git([
        'show', '-s', '--no-show-signature', '--format=%an <%ae>%n%cn <%ce>', commit,
      ]).trimEnd().split('\n');
      checkIdentity('Commit author', author);
      if (committer !== githubCommitter) checkIdentity('Committer', committer);
      checkPublic(git, commit);
      inspected.add(commit);
    }
    if (commits.length > 0) {
      scanSecrets('the outgoing commits', [
        `--log-opts=--root --diff-merges=separate --no-ext-diff --no-textconv --no-renames ${range}`,
      ]);
    }
  }
}

try {
  if (process.argv[2] === 'pre-commit') {
    checkIdentity('Commit author', effectiveIdentity('GIT_AUTHOR_IDENT'));
    checkIdentity('Committer', effectiveIdentity('GIT_COMMITTER_IDENT'));
    checkPublic(git);
    scanSecrets('the staged changes', ['--staged']);
  } else if (process.argv[2] === 'pre-push') {
    checkPush(readFileSync(0, 'utf8'));
  } else {
    throw new Error('Run the pre-commit or pre-push hook.');
  }
} catch (error) {
  process.exitCode = 1;
  console.error(error.message);
}
