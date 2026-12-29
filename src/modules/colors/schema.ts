import { sql } from 'drizzle-orm';
import { boolean, check, integer, jsonb, pgTable, text } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { guildId } from '../../core/schema.js';
import { oneOf } from '../../core/columns.js';

const stages = ['idle', 'preview', 'running', 'paused'] as const;
const roleId = z.string().regex(/^\d{17,20}$/);
const item = z.object({ id: roleId, owned: z.boolean() });
export const items = z
  .array(item)
  .max(249)
  .refine((list) => new Set(list.map((x) => x.id)).size === list.length);
export type ColorItem = z.infer<typeof item>;
export const planSchema = z.object({
  set: z.enum(['soft', 'vivid', 'earth', 'cool']).nullable(),
  targets: z.array(roleId).max(249),
  members: z.int().nonnegative(),
  serial: z.int().positive(),
  pending: z
    .object({
      name: z.string().max(100),
      hex: z.string().regex(/^#[0-9A-F]{6}$/),
      attemptedAt: z.int().positive().optional(),
    })
    .nullable(),
});
export type Plan = z.infer<typeof planSchema>;

// One versioned snapshot per guild. A checkpoint commits both progress and ownership.
export const colorState = pgTable(
  'color_state',
  {
    guildId: guildId().primaryKey(),
    revision: integer('revision').notNull().default(1),
    stage: text('stage', { enum: stages }).notNull().default('idle'),
    roles: jsonb('roles').$type<ColorItem[]>().notNull().default([]),
    plan: jsonb('plan').$type<Plan>(),
    stop: boolean('stop').notNull().default(false),
    failure: text('failure', { enum: ['permission', 'capacity', 'uncertain', 'discord'] }),
  },
  (t) => [
    check('color_stage', oneOf(t.stage, stages)),
    check('color_has_plan', sql`(${t.stage}='idle') = (${t.plan} IS NULL)`),
    check(
      'color_limit',
      sql`jsonb_array_length(${t.roles}) <= 249 AND jsonb_array_length(${t.plan}->'targets') <= 249`,
    ),
    check('color_set', sql`${t.plan}->>'set' IN ('soft','vivid','earth','cool')`),
    check(
      'color_pending',
      sql`char_length(${t.plan}->'pending'->>'name') <= 100 AND (${t.plan}->'pending'->>'hex') ~ '^#[0-9A-F]{6}$'`,
    ),
  ],
);
export type State = typeof colorState.$inferSelect;
