// The demo business for the test site (#43): the local demo seed, with a new random password for each login, since
// the seed's own password is in this public repo. Writes the SQL to a git-ignored file and prints the passwords once.
//   node scripts/test-site-seed.ts
//   then: npx cf d1 migrations apply <database id> --dir .cloudflare/test-site-seed --table seed_migrations
// (docs/deploy.md). Applied as a seed migration, like the local seed, so it runs once.
// The Console's seed (0002) is left out on purpose: make a Console login with scripts/console-user.ts instead.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { hashPassword } from '../src/server/auth/password.ts';

const FILES = ['0001_demo.sql', '0003_phone.sql', '0004_no_ready_step.sql'];
const DIR = '.cloudflare/test-site-seed';
const OUT = `${DIR}/0001_test_site.sql`;

const password = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(12)))).replace(/[+/=]/g, '');

let sql = FILES.map((f) => `-- ${f}\n${readFileSync(new URL(`./seed/${f}`, import.meta.url), 'utf8')}`).join('\n');

// Each login row: ('<id>', '<tenant>', '<email>', '<name>', '<role>', '<hash>')
const logins: { email: string; password: string }[] = [];
const row = /\('([^']+)',\s*'([^']+)',\s*'([^']+@[^']+)',\s*'([^']*)',\s*'([^']+)',\s*'(pbkdf2-sha256\$[^']+)'\)/g;
const rows = [...sql.matchAll(row)];
if (!rows.length) throw new Error('No logins found in the seed: has its users insert changed shape?');
for (const m of rows) {
  const pw = password();
  logins.push({ email: m[3]!, password: pw });
  sql = sql.replace(m[6]!, await hashPassword(pw));
}
if (/pbkdf2-sha256\$100000\$Z7ucmf/.test(sql)) throw new Error('A seed password was left unchanged.');

mkdirSync(DIR, { recursive: true });
writeFileSync(OUT, sql);
console.log(`Wrote ${OUT}. The demo business's logins (shown only now; keep them somewhere safe):`);
for (const l of logins) console.log(`  ${l.email}  ${l.password}`);
