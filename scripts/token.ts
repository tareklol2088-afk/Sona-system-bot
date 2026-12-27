/** Either flag of a pair means that the switch is on in the Developer Portal. */
const INTENTS = [
  { name: 'Server Members Intent', flags: (1 << 14) | (1 << 15) },
  { name: 'Message Content Intent', flags: (1 << 18) | (1 << 19) },
];

/** What is wrong with the bot in the Developer Portal, in words. Null if it can start. */
export function problemOf(status: number, application: { flags?: number }): string | null {
  if (status === 401) {
    return 'Discord does not accept this token. Copy a new one into .env: Bot page > Reset Token.';
  }
  if (status !== 200) return `Discord answered with ${status}. Try again in a minute.`;
  const off = INTENTS.filter(({ flags }) => ((application.flags ?? 0) & flags) === 0);
  if (off.length === 0) return null;
  return `Turn these on in the Developer Portal, on the Bot page, then save: ${off.map(({ name }) => name).join(', ')}.`;
}

/** Asks Discord about the bot of this token, before anything else starts. */
export async function checkToken(token: string): Promise<{ id: string; problem: string | null }> {
  let response: Response;
  try {
    response = await fetch('https://discord.com/api/v10/applications/@me', {
      headers: { authorization: `Bot ${token}` },
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return { id: '', problem: 'Could not reach Discord. Check the internet connection or VPN.' };
  }
  const body = (await response.json().catch(() => ({}))) as { id?: string; flags?: number };
  return { id: body.id ?? '', problem: problemOf(response.status, body) };
}
