const MAX_LENGTH = 100;

/** Format `module:action:id`. State lives in the database, so buttons keep working after a restart. */
export function customId(module: string, action: string, id: string | number = ''): string {
  const value = `${module}:${action}:${id}`;
  if (value.length > MAX_LENGTH) throw new Error(`Custom id is too long: ${value}`);
  return value;
}

export function parseCustomId(
  value: string,
): { module: string; action: string; id: string } | null {
  const match = /^([^:]+):([^:]+):(.*)$/s.exec(value);
  if (!match) return null;
  const [, module = '', action = '', id = ''] = match;
  return { module, action, id };
}
