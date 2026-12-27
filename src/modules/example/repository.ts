import { eq, sql } from 'drizzle-orm';
import type { Database } from '../../core/database.js';
import { exampleCounts } from './schema.js';

export class ExampleRepository {
  constructor(private readonly db: Database) {}

  async count(guildId: string): Promise<number> {
    const [row] = await this.db
      .select()
      .from(exampleCounts)
      .where(eq(exampleCounts.guildId, guildId));
    return row?.value ?? 0;
  }

  /** One statement, so two people who press at the same moment both count. */
  async add(guildId: string): Promise<void> {
    await this.db
      .insert(exampleCounts)
      .values({ guildId, value: 1 })
      .onConflictDoUpdate({
        target: exampleCounts.guildId,
        set: { value: sql`${exampleCounts.value} + 1` },
      });
  }
}
