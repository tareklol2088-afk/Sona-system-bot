import { and, eq, sql } from 'drizzle-orm';
import type { Database } from '../../core/database.js';
import { UserError } from '../../core/errors.js';
import { Serializer } from '../../core/serializer.js';
import { colorState as table, items, planSchema, type State } from './schema.js';

export class ColorRepository {
  readonly serial = new Serializer();
  constructor(private readonly db: Database) {}
  async get(guildId: string): Promise<State> {
    const read = () => this.db.select().from(table).where(eq(table.guildId, guildId));
    let [state] = await read();
    if (!state) {
      await this.db.insert(table).values({ guildId }).onConflictDoNothing();
      [state] = await read();
    }
    if (!state) throw new Error('Missing color state');
    return state;
  }
  async save(
    state: State,
    changes: Partial<Pick<State, 'roles' | 'plan' | 'stage' | 'stop' | 'failure'>>,
  ) {
    if (changes.roles) items.parse(changes.roles);
    if (changes.plan) planSchema.parse(changes.plan);
    const [result] = await this.db
      .update(table)
      .set({ ...changes, revision: state.revision + 1 })
      .where(
        and(
          eq(table.guildId, state.guildId),
          eq(table.revision, state.revision),
          eq(table.stage, state.stage),
        ),
      )
      .returning();
    if (!result) throw new UserError('settings.conflict');
    return result;
  }
  // A stop can arrive during an HTTP request. Its flag survives the in-flight checkpoint.
  async stop(guildId: string, serial: number) {
    const result = await this.db
      .update(table)
      .set({ stop: true })
      .where(
        and(
          eq(table.guildId, guildId),
          eq(table.stage, 'running'),
          sql`(${table.plan}->>'serial')::int = ${serial}`,
        ),
      )
      .returning();
    if (!result.length) throw new UserError('settings.conflict');
  }
  active() {
    return this.db.select({ id: table.guildId }).from(table).where(eq(table.stage, 'running'));
  }
}
