const allowedPath = /^(?:\.gitignore|AGENTS\.md|CLAUDE\.md|README\.md|briefings\/(?:\.gitkeep|\d{4}-\d{2}-\d{2}-(?:am|pm)\.md)|(?:site|scripts|\.github|\.githooks)\/.+)$/s;
const privatePath = /(?:^|\/)(?:\.env(?:\.[^/]*)?|(?:qa-plan|implementation-plan|phase1-prompt|prompt)\.md|sources\.ya?ml|[^/]+\.(?:key|pem|p12))(?:\/|$)/i;
const privateMarkers = [
  'claude[.]ai/artifact/',
  '(^|[^[:alnum:]_])([p]rompt[.]md|[s]ources[.]ya?ml|[R]3a)([^[:alnum:]_]|$)',
  '^[[:space:]]*[-*]?[[:space:]]*[R]([1-9]|10)[a-z]?[.:][[:space:]]',
  '([A]NTHROPIC_API_KEY|[S]ITE_DEPLOY_KEY)[[:space:]]*=',
  '-----BEGIN([[:space:]][A-Z0-9]+)*[[:space:]]PRIVATE KEY-----',
].join('|');

export function checkPublic(git, commit) {
  const changedPaths = ['--name-only', '-z', '--no-renames', '--diff-filter=ACMRT'];
  const change = commit
    ? ['diff-tree', '--root', '-m', '-r', '--no-commit-id', ...changedPaths, commit]
    : ['diff', '--cached', ...changedPaths];
  const paths = [...new Set(git(change).split('\0').filter(Boolean))];

  for (const path of paths) {
    if (!allowedPath.test(path) || privatePath.test(path)) {
      throw new Error(`Public upload path is not allowed: ${JSON.stringify(path)}.`);
    }
  }
  if (paths.length === 0) return;

  const files = git([
    '--literal-pathspecs', 'grep', '-l', '-z', '--text', '-E',
    ...(commit ? [] : ['--cached']), '-e', privateMarkers,
    ...(commit ? [commit] : []), '--', ...paths,
  ], [0, 1]);
  if (files) {
    throw new Error(`Public upload contains a private-content marker in ${JSON.stringify(files.split('\0')[0])}.`);
  }
}
