import pino, { type Logger as PinoInstance } from 'pino';
import type { LogContext, LoggerPort } from '../../application/ports/index.js';

export function createPinoInstance(level: string, pretty = false): PinoInstance {
  return pino({
    level,
    redact: {
      paths: [
        'req.headers.authorization',
        'req.headers.cookie',
        '*.password',
        '*.token',
        '*.jwtSecret',
        '*.DATABASE_URL',
        '*.REDIS_URL',
      ],
      censor: '[REDACTED]',
    },
    ...(pretty
      ? {
          formatters: {
            level(label) {
              return { level: label };
            },
          },
        }
      : {}),
  });
}

export class PinoLoggerAdapter implements LoggerPort {
  constructor(private readonly logger: PinoInstance) {}

  debug(message: string, context?: LogContext): void {
    if (context) {
      this.logger.debug(context, message);
      return;
    }
    this.logger.debug(message);
  }

  info(message: string, context?: LogContext): void {
    if (context) {
      this.logger.info(context, message);
      return;
    }
    this.logger.info(message);
  }

  warn(message: string, context?: LogContext): void {
    if (context) {
      this.logger.warn(context, message);
      return;
    }
    this.logger.warn(message);
  }

  error(message: string, context?: LogContext): void {
    if (context) {
      this.logger.error(context, message);
      return;
    }
    this.logger.error(message);
  }

  child(bindings: LogContext): LoggerPort {
    return new PinoLoggerAdapter(this.logger.child(bindings));
  }
}

export class NoopLogger implements LoggerPort {
  debug(): void {}
  info(): void {}
  warn(): void {}
  error(): void {}
  child(): LoggerPort {
    return this;
  }
}
