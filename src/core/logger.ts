import { pino, stdSerializers, type DestinationStream, type Logger } from 'pino';

export type { Logger };

/** Discord puts webhook and interaction tokens in the URL, and its errors carry that URL. */
function hideUrlTokens(text: string): string {
  return text.replace(/(\/(?:webhooks|interactions)\/\d+\/)[^/?\s"]+/g, '$1[redacted]');
}

function serializeError(error: Error): object {
  const entries = Object.entries(stdSerializers.err(error)).map(([key, value]) => [
    key,
    typeof value === 'string' ? hideUrlTokens(value) : value,
  ]);
  return Object.fromEntries(entries) as object;
}

export function createLogger(level: string, destination?: DestinationStream): Logger {
  return pino(
    {
      level,
      serializers: { err: serializeError },
      redact: {
        paths: ['token', '*.token', 'authorization', '*.authorization', 'connectionString'],
        censor: '[redacted]',
      },
    },
    destination,
  );
}
