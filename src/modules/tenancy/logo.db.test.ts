import { afterAll, beforeAll, expect, it } from 'vitest';
import type { Ctx } from '~/server/context';
import { startTestDb } from '~/test/d1';
import { saveOverrides, getOverrides } from '~/modules/settings/service';
import { kioskSettings } from '~/modules/settings/groups';
import { settings, tenants } from '~/db/schema';
import { currentBrand, setLogo } from './service';

let t: Awaited<ReturnType<typeof startTestDb>>;
let demo: Ctx;
beforeAll(async () => {
  t = await startTestDb();
  demo = await t.ctxFor('t_demo');
}, 30_000);
afterAll(() => t?.stop());

it('changes the logo and says which picture to delete, for that business only (D88)', async () => {
  const { id } = await currentBrand(demo);
  expect(await setLogo(demo, id, 't_demo/a.webp')).toBeNull();
  expect(await setLogo(demo, id, 't_demo/b.webp')).toBe('t_demo/a.webp');
  await t.db.insert(tenants).values({ id: 't_logo', slug: 'logo-other', name: 'Other' });
  await expect(setLogo({ ...demo, tenantId: 't_logo' }, id, null)).rejects.toThrow();
  expect((await currentBrand(demo)).logoKey).toBe('t_demo/b.webp');
});

it('a kiosk still set to the old "different image" choice reads and saves', async () => {
  await t.db.insert(settings).values({ tenantId: 't_demo', scope: 'account', scopeId: 't_demo', group: 'kiosk', values: { splashLogo: 'custom', splashLogoKey: 'x', splashHeading: 'Hello' }, updatedAt: new Date() })
    .onConflictDoUpdate({ target: [settings.tenantId, settings.scope, settings.scopeId, settings.group], set: { values: { splashLogo: 'custom', splashLogoKey: 'x', splashHeading: 'Hello' } } });
  const now = await getOverrides(demo, kioskSettings, 'account', 't_demo');
  expect(now).toEqual({ splashHeading: 'Hello' });
  await saveOverrides(demo, kioskSettings, 'account', 't_demo', now);
});
