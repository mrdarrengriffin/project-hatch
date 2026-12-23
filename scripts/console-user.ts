// Creates a Console (platform) user (issue #12): prints the SQL to run and a new random password, once.
//   node scripts/console-user.ts <email> "<name>"
//   node scripts/console-user.ts --reset <email>      a lost passkey or password: a new password, no passkeys (D77)
//   then: npx cf d1 query <database id> --sql "<the printed SQL>"   (the id: npx cf d1 list)
// The password is shown here only; change it after signing in (click your name in the Console's sidebar).
import { hashPassword } from '../src/server/auth/password.ts';

const reset = process.argv[2] === '--reset';
const [email, name = ''] = process.argv.slice(reset ? 3 : 2);
if (!email || (!name && !reset) || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error('Usage: node scripts/console-user.ts <email> "<name>", or --reset <email>');
  process.exit(1);
}

const bytes = crypto.getRandomValues(new Uint8Array(18));
const password = btoa(String.fromCharCode(...bytes)).replace(/[+/=]/g, '');
const hash = await hashPassword(password);
const sql = (s: string) => `'${s.replace(/'/g, "''")}'`;

const who = `tenant_id IS NULL AND email = ${sql(email.trim().toLowerCase())}`;

if (reset)
  console.log(`UPDATE users SET password_hash = ${sql(hash)}, session_epoch = session_epoch + 1 WHERE ${who};
DELETE FROM passkeys WHERE user_id IN (SELECT id FROM users WHERE ${who});`);
else
  console.log(`INSERT INTO users (id, tenant_id, email, name, role, password_hash)
  SELECT ${sql(crypto.randomUUID())}, NULL, ${sql(email.trim().toLowerCase())}, ${sql(name.trim())}, 'platform', ${sql(hash)}
  WHERE NOT EXISTS (SELECT 1 FROM users WHERE ${who});`);
console.error(`\nPassword for ${email}: ${password}`);
