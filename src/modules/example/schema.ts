import { integer, pgTable } from 'drizzle-orm/pg-core';
import { guildId } from '../../core/schema.js';

export const exampleCounts = pgTable('example_counts', {
  guildId: guildId().primaryKey(),
  value: integer('value').notNull(),
});
