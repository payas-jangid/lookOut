import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/infrastructure/config/env.js';

describe('loadConfig', () => {
  it('applies safe defaults for local development', () => {
    const config = loadConfig({});

    expect(config.NODE_ENV).toBe('development');
    expect(config.PORT).toBe(4000);
    expect(config.FEED_MODE).toBe('mock');
    expect(config.REDIS_URL).toContain('6380');
    expect(config.DATABASE_URL).toContain('5433');
  });

  it('parses and coerces valid overrides', () => {
    const config = loadConfig({
      NODE_ENV: 'production',
      PORT: '8080',
      LOG_LEVEL: 'warn',
      FEED_MODE: 'live',
      JWT_SECRET: 'super-secret-production-signing-key',
    });

    expect(config.NODE_ENV).toBe('production');
    expect(config.PORT).toBe(8080);
    expect(config.LOG_LEVEL).toBe('warn');
    expect(config.FEED_MODE).toBe('live');
  });

  it('throws descriptive errors on invalid configuration', () => {
    expect(() => loadConfig({ PORT: '70000' })).toThrow(/Invalid environment configuration/);
    expect(() => loadConfig({ FEED_MODE: 'scrape' })).toThrow(/Invalid environment configuration/);
    expect(() => loadConfig({ JWT_SECRET: 'too-short' })).toThrow(
      /Invalid environment configuration/,
    );
  });
});
