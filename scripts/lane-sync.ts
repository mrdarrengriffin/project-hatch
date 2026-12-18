// npm run lane:sync (in a lane, docs/working.md): bring the lane up to date with main.
// 1. Drops the lane's uncommitted migration files (and a hand-off migration commit, if main moved since).
// 2. Rebases the lane's commits onto the latest origin/main.
// 3. Generates the lane's migration again on top of main's (if its schema differs), installs packages if they changed,
//    and rebuilds the local database from scratch with the demo seed.
// Run it whenever main has moved, and always just before hand-off; then commit the migration it reports.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const run = (cmd: string, args: string[]) => execFileSync(cmd, args, { stdio: 'inherit' });
const out = (cmd: string, args: string[]) => execFileSync(cmd, args, { encoding: 'utf8' }).trim();
const fail = (message: string): never => {
  console.error(message);
  process.exit(1);
};

if (!existsSync('.lane.json')) fail('lane:sync runs in a lane (a checkout made by npm run lane). On main, git pull --rebase instead.');
const lane = JSON.parse(readFileSync('.lane.json', 'utf8')) as { name: string };

// Not out(): trimming would cut the first line's leading status column (" M path"), and slice(3) relies on it.
const changes = execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).split('\n').filter(Boolean);
const outside = changes.filter((l) => !l.slice(3).startsWith('migrations/') && !l.endsWith('.lane.json'));
if (outside.length) fail(`Commit (or stash) your work first:\n${outside.join('\n')}`);

run('git', ['fetch', 'origin']);

// A migration commit made at hand-off goes too: it's generated again below, on top of the new main.
const onlyMigrations = (rev: string) => {
  const files = out('git', ['show', '--name-only', '--format=', rev]).split('\n').filter(Boolean);
  return files.length > 0 && files.every((f) => f.startsWith('migrations/'));
};
while (out('git', ['rev-list', '--count', 'origin/main..HEAD']) !== '0' && onlyMigrations('HEAD')) {
  console.log('Dropping the hand-off migration commit; it will be generated again on top of main.');
  run('git', ['reset', '--hard', 'HEAD~1']);
}
run('git', ['checkout', '--', 'migrations']);
run('git', ['clean', '-fdq', 'migrations']);

const before = out('git', ['rev-parse', 'HEAD']);
try {
  run('git', ['rebase', 'origin/main']);
} catch {
  fail('The rebase stopped on a conflict. Resolve it (git status), run git rebase --continue, then npm run lane:sync again.');
}
const changed = out('git', ['diff', '--name-only', before, 'HEAD']).split('\n');
if (changed.includes('package-lock.json')) run('npm', ['ci']);
if (changed.includes('cloudflare.config.ts')) run('npm', ['run', 'generate-types']);

run('npx', ['drizzle-kit', 'generate', '--name', lane.name.replace(/-/g, '_')]);
run('npm', ['run', 'db:reset:local']);

const migration = out('git', ['status', '--porcelain', 'migrations']);
console.log(
  migration
    ? `\nUp to date with main. This lane's migration (commit it at hand-off, by path):\n${migration}`
    : '\nUp to date with main. No schema changes, so no migration.',
);
