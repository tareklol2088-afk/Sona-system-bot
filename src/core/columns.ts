import { sql, type AnyColumn } from 'drizzle-orm';
import { bigint, customType, timestamp } from 'drizzle-orm/pg-core';

/** Discord IDs overflow a JS number, so they are bigint in SQL and string in code. */
export const snowflake = customType<{ data: string; driverData: string }>({
  dataType: () => 'bigint',
});

export const moment = (name: string) => timestamp(name, { withTimezone: true });

export const snowflakes = customType<{ data: string[]; driverData: string[] }>({
  dataType: () => 'bigint[]',
});

export const bytes = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => 'bytea',
});

export const id = () => bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity();
export const createdAt = () => moment('created_at').notNull().defaultNow();

/** For a CHECK on a column that takes one of a few words. */
export const oneOf = (column: AnyColumn, values: readonly string[]) =>
  sql`${column} IN (${sql.raw(values.map((value) => `'${value}'`).join(', '))})`;
