import { eq } from 'drizzle-orm';
import { platformSettings } from '~/db/schema';
import type { Db } from '~/server/db';
import { resolveNewBusiness, type DefaultsPart, type NewBusinessDefaults } from './new-business';
import { parseNotice, showingNotice, type Notice } from './notice';

/**
 * Platform settings (D46): one row per key, no `tenant_id`. Only Console pages save them; businesses read the
 * notice. Takes the database, not a business's `Ctx`, as the Console works across businesses.
 */

export async function platformSetting(db: Db, key: string): Promise<unknown> {
  const row = await db.query.platformSettings.findFirst({ where: eq(platformSettings.key, key) });
  return row?.value;
}

export async function savePlatformSetting(db: Db, key: string, value: unknown): Promise<void> {
  const updatedAt = new Date();
  await db
    .insert(platformSettings)
    .values({ key, value, updatedAt })
    .onConflictDoUpdate({ target: platformSettings.key, set: { value, updatedAt } });
}

const NOTICE = 'notice';
const NEW_BUSINESS = 'new-business';

export async function getNotice(db: Db): Promise<Notice> {
  return parseNotice(await platformSetting(db, NOTICE));
}

export async function saveNotice(db: Db, notice: Notice): Promise<void> {
  await savePlatformSetting(db, NOTICE, notice);
}

/** For the admin and kitchen display: the notice to show now, or null. */
export async function currentNotice(db: Db, now = Date.now()): Promise<string | null> {
  return showingNotice(await getNotice(db), now);
}

export async function newBusinessDefaults(db: Db): Promise<NewBusinessDefaults> {
  return resolveNewBusiness(await platformSetting(db, NEW_BUSINESS));
}

/** Change one part of what new businesses start with; null puts that part back to Hatch's own. */
export async function saveNewBusinessPart<P extends DefaultsPart>(db: Db, part: P, value: NewBusinessDefaults[P] | null): Promise<void> {
  const stored = await platformSetting(db, NEW_BUSINESS);
  const next: Record<string, unknown> = { ...(stored && typeof stored === 'object' ? stored : {}) };
  if (value === null) delete next[part];
  else next[part] = value;
  await savePlatformSetting(db, NEW_BUSINESS, next);
}
