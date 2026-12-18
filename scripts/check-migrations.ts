// CI: the migration list is one unbroken sequence (no two 0016s, no file the journal doesn't list, no gaps), which is
// what two lanes generating migrations at once would break (docs/working.md).
import { existsSync, readFileSync, readdirSync } from 'node:fs';

const journal = JSON.parse(readFileSync('migrations/meta/_journal.json', 'utf8')) as { entries: { idx: number; tag: string }[] };
const problems: string[] = [];
const tags = new Set<string>();
journal.entries.forEach((e, i) => {
  const n = String(i).padStart(4, '0');
  if (e.idx !== i) problems.push(`entry ${i} has idx ${e.idx}`);
  if (!e.tag.startsWith(`${n}_`)) problems.push(`entry ${i} is tagged ${e.tag}, expected ${n}_…`);
  if (tags.has(e.tag)) problems.push(`${e.tag} is listed twice`);
  tags.add(e.tag);
  if (!existsSync(`migrations/${e.tag}.sql`)) problems.push(`migrations/${e.tag}.sql is missing`);
  if (!existsSync(`migrations/meta/${n}_snapshot.json`)) problems.push(`migrations/meta/${n}_snapshot.json is missing`);
});
for (const f of readdirSync('migrations').filter((f) => f.endsWith('.sql'))) {
  if (!tags.has(f.slice(0, -4))) problems.push(`migrations/${f} isn't in the journal`);
}
if (problems.length) {
  console.error(`Migrations are out of order:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(`${journal.entries.length} migrations in order.`);
