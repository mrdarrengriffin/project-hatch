import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { bool, createdAt, id, tenantId, timestamp } from '../../db/columns';
import { tenants } from '../tenancy/schema';

/** Per feature: on or off, and a model that overrides the platform default (null: use the default). */
export type BusinessAiFeatures = Record<string, { on: boolean; model: string | null }>;

/**
 * A business's AI add-on (issue #11, #12), set only in the Console. No row: AI is off. A feature with no entry is on
 * whenever AI is, on the platform default model.
 */
export const businessAi = sqliteTable('business_ai', {
  tenantId: tenantId()
    .primaryKey()
    .references(() => tenants.id),
  enabled: bool('enabled', false),
  features: text('features', { mode: 'json' }).$type<BusinessAiFeatures>().notNull().default({}),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
});

/**
 * Ready: waiting for staff. Used: staff chose it. Discarded: staff kept their own. Refused: the photo check turned the
 * photo away (only the check was paid for). Failed: the model didn't answer.
 */
export type AiGenerationStatus = 'ready' | 'used' | 'discarded' | 'refused' | 'failed';

/**
 * Every AI run for a business (issue #11): what it was for, which model, how it ended and what it cost, so the
 * Console can show usage and costs. A result waits in R2 (`result_key`) until staff use or discard it.
 */
export const aiGenerations = sqliteTable(
  'ai_generations',
  {
    id: id(),
    tenantId: tenantId().references(() => tenants.id),
    feature: text('feature').notNull(),
    /** The catalogue id of the model (`src/modules/ai/catalogue.ts`). */
    model: text('model').notNull(),
    /** What the result is for: `item` and its id. */
    subject: text('subject').notNull(),
    subjectId: text('subject_id').notNull(),
    /** The prompt the photo check chose (`studio` or `closeup`); null when refused. */
    prompt: text('prompt'),
    status: text('status').$type<AiGenerationStatus>().notNull(),
    /** Why it was refused or failed, as shown to staff. */
    message: text('message'),
    sourceKey: text('source_key'),
    resultKey: text('result_key'),
    /** The AI Gateway log entries of every request (check and enhance), for their costs. */
    logIds: text('log_ids', { mode: 'json' }).$type<string[]>().notNull().default([]),
    /** What the requests cost us, in millionths of a US dollar (the gateway bills in dollars); null until known. */
    costMicros: integer('cost_micros'),
    createdAt: createdAt(),
    decidedAt: timestamp('decided_at'),
  },
  (t) => [index('ai_generations_tenant_idx').on(t.tenantId, t.createdAt)],
);
