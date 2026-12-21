import { defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { guarded, kitchen } from '~/server/actions';
import { ISSUE_AREAS, ISSUE_SEVERITIES, MAX_ISSUE_TEXT } from './rules';
import { ordersToReport, recentIssues, reportIssue } from './service';

/** Report an issue (#41): anyone signed in to the admin, and the paired kitchen display. */
const anyone = kitchen('signedIn');

export const issueActions = {
  report: defineAction({
    accept: 'form',
    input: z.object({
      area: z.enum(ISSUE_AREAS),
      severity: z.enum(ISSUE_SEVERITIES),
      message: z.string().max(MAX_ISSUE_TEXT),
      orderId: z.string().max(64).optional(),
      page: z.string().max(200).optional(),
      keepLogs: z.string().optional(),
      photo: z.instanceof(File).optional(),
    }),
    handler: guarded(anyone, (i, ctx) => reportIssue(ctx, { ...i, keepLogs: i.keepLogs === 'on' })),
  }),
  orders: defineAction({ handler: guarded(anyone, (_: void, ctx) => ordersToReport(ctx)) }),
  mine: defineAction({ handler: guarded(anyone, (_: void, ctx) => recentIssues(ctx)) }),
};
