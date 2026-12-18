// Lanes (docs/working.md): one session per issue, each in its own git worktree, branch, dev server port and local
// database, so sessions never touch each other's files.
//
//   npm run lane -- <name> [issue]  new lane from the latest main: ../<repo>-lanes/<name> on branch lane/<name>
//   npm run lane -- list            every lane: branch, port, commits ahead of main, uncommitted changes
//   npm run lane -- remove <name>   remove a lane's worktree (refuses with uncommitted changes) and its branch if merged
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

const FIRST_PORT = 4401;

const run = (cmd: string, args: string[], cwd?: string) => execFileSync(cmd, args, { cwd, stdio: 'inherit' });
const out = (cmd: string, args: string[], cwd?: string) => execFileSync(cmd, args, { cwd, encoding: 'utf8' }).trim();

// The main checkout, wherever this runs from (a lane's .git points back at it).
const main = dirname(resolve(out('git', ['rev-parse', '--git-common-dir'])));
const lanesDir = join(dirname(main), `${basename(main)}-lanes`);

interface Lane {
  name: string;
  port: number;
  branch: string;
}

function lanes(): (Lane & { dir: string })[] {
  if (!existsSync(lanesDir)) return [];
  return readdirSync(lanesDir)
    .map((name) => join(lanesDir, name))
    .filter((dir) => existsSync(join(dir, '.lane.json')))
    .map((dir) => ({ dir, ...(JSON.parse(readFileSync(join(dir, '.lane.json'), 'utf8')) as Lane) }));
}

function create(name: string, issue?: string) {
  if (!/^[a-z0-9][a-z0-9-]{1,38}$/.test(name)) throw new Error('Lane names are lower case letters, numbers and dashes, e.g. ai-photos.');
  issue = issue?.replace(/^#/, '');
  if (issue && !/^\d+$/.test(issue)) throw new Error('The issue is its number, e.g. 11.');
  const dir = join(lanesDir, name);
  if (existsSync(dir)) throw new Error(`${dir} already exists.`);
  const taken = new Set(lanes().map((l) => l.port));
  let port = FIRST_PORT;
  while (taken.has(port)) port++;

  run('git', ['fetch', 'origin'], main);
  run('git', ['worktree', 'add', '-b', `lane/${name}`, dir, 'origin/main'], main);
  writeFileSync(join(dir, '.lane.json'), JSON.stringify({ name, port, branch: `lane/${name}` } satisfies Lane, null, 2) + '\n');
  // Local secrets aren't in git: the lane gets a copy of the main checkout's.
  if (existsSync(join(main, '.dev.vars'))) copyFileSync(join(main, '.dev.vars'), join(dir, '.dev.vars'));
  run('npm', ['ci'], dir);
  run('npm', ['run', 'generate-types'], dir);
  run('npm', ['run', 'db:reset:local'], dir);
  // The session's first prompt goes on the command line, so the lane starts briefed.
  const brief = issue
    ? `You're the ${name} lane: work on #${issue}. Read docs/working.md.`
    : `You're the ${name} lane. Read docs/working.md, then ask me which issue to work on.`;
  console.log(`
Lane ${name} is ready: ${dir}
  Branch lane/${name} · dev server http://localhost:${port} · its own local database (demo seed)
  Start its session:  cd ${dir} && claude "${brief}"`);
}

function list() {
  const all = lanes();
  if (!all.length) return console.log('No lanes. Start one with: npm run lane -- <name>');
  for (const l of all) {
    const ahead = out('git', ['rev-list', '--count', `origin/main..${l.branch}`], l.dir);
    const behind = out('git', ['rev-list', '--count', `${l.branch}..origin/main`], l.dir);
    const dirty = out('git', ['status', '--porcelain'], l.dir) ? ' · uncommitted changes' : '';
    console.log(`${l.name.padEnd(24)} ${l.branch.padEnd(30)} :${l.port}  ${ahead} ahead, ${behind} behind main${dirty}`);
  }
}

function remove(name: string) {
  const lane = lanes().find((l) => l.name === name);
  if (!lane) throw new Error(`No lane called ${name}.`);
  const dirty = out('git', ['status', '--porcelain'], lane.dir)
    .split('\n')
    .filter((l) => l && !l.endsWith('.lane.json'));
  if (dirty.length) throw new Error(`${name} has uncommitted changes:\n${dirty.join('\n')}\nCommit or discard them first.`);
  run('git', ['worktree', 'remove', '--force', lane.dir], main);
  try {
    // Only deletes the branch if it's merged into main; otherwise it's kept for later.
    run('git', ['branch', '-d', lane.branch], main);
  } catch {
    console.log(`Kept branch ${lane.branch}: it isn't merged into main yet.`);
  }
}

const [cmd, arg] = process.argv.slice(2);
try {
  if (!cmd) throw new Error('Usage: npm run lane -- <name> [issue] | list | remove <name>');
  if (cmd === 'list') list();
  else if (cmd === 'remove') remove(arg ?? '');
  else create(cmd, arg);
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}
