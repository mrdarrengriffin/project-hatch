import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { createdAt, id, tenantId, timestamp } from '../../db/columns';
import { tenants } from '../tenancy/schema';
import type { ContainerId, FramingId, LookId } from './photos/looks';

/** Per feature: on or off, and a model that overrides the platform default (null: use the default). */
export type BusinessAiFeatures = Record<string, { on: boolean; model: string | null }>;

/**
 * A business's AI settings (issue #11, #12), set only in the Console. Whether it has AI at all is the `ai` feature
 * (D58). A feature with no entry is on whenever AI is, on the platform default model.
 */
export const businessAi = sqliteTable('business_ai', {
  tenantId: tenantId()
    .primaryKey()
    .references(() => tenants.id),
  features: text('features', { mode: 'json' }).$type<BusinessAiFeatures>().notNull().default({}),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
});

/**
 * Making: asked for, not back yet. Ready: made and kept, but not on the menu. Used: on the menu. Discarded: staff threw it away, or its dish has a new photo. Refused: the photo check turned the
 * photo away (only the check was paid for). Failed: the model didn't answer.
 */
export type AiGenerationStatus = 'making' | 'ready' | 'used' | 'discarded' | 'refused' | 'failed';

/**
 * Every AI run for a business (issue #11): what it was for, which model, how it ended and what it cost, so the
 * Console can show usage and costs. A photo is kept in R2 (`result_key`) until staff
 * discard it: each dish has one at most (D83).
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
    /** The prompt the photo check chose (`studio`, `scene` or `closeup`); null when refused. */
    prompt: text('prompt'),
    /** The look and framing asked for (#15, `photos/looks.ts`); null on translations and older runs. */
    look: text('look').$type<LookId>(),
    framing: text('framing').$type<FramingId>(),
    /** What the food was put in (D87); null on older runs, which is as photographed. */
    container: text('container').$type<ContainerId>(),
    /** A piece lost to a bad background removal was filled in: a guess, so staff must say they've compared it. */
    repaired: integer('repaired', { mode: 'boolean' }).notNull().default(false),
    status: text('status').$type<AiGenerationStatus>().notNull(),
    /** Shown to staff: why it was refused or failed, or notes on a photo (one a line). */
    message: text('message'),
    sourceKey: text('source_key'),
    resultKey: text('result_key'),
    /** The browser has finished it (cut-outs trimmed and centred); until then `result_key` is as the model made it. */
    finished: integer('finished', { mode: 'boolean' }).notNull().default(false),
    /** The AI Gateway log entries of every request (check and enhance), for their costs. */
    logIds: text('log_ids', { mode: 'json' }).$type<string[]>().notNull().default([]),
    /** What the requests cost us, in millionths of a US dollar (the gateway bills in dollars); null until known. */
    costMicros: integer('cost_micros'),
    createdAt: createdAt(),
    decidedAt: timestamp('decided_at'),
  },
  (t) => [index('ai_generations_tenant_idx').on(t.tenantId, t.createdAt)],
);
