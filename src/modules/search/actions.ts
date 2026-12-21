import { defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { can, guarded } from '~/server/actions';
import { AppError } from '~/server/errors';
import { hasFeature } from '~/modules/features/service';
import { search } from './service';

/** Admin search (#36): anyone signed in to the admin of a business the Console has given search to. */
export const searchActions = {
  find: defineAction({
    input: z.object({ q: z.string().max(200) }),
    handler: guarded(can('signedIn'), async ({ q }, ctx) => {
      if (!(await hasFeature(ctx, 'search'))) throw new AppError('Search isn’t switched on for this business.', 'forbidden');
      return search(ctx, q);
    }),
  }),
};
