import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const SERVER_SRC = resolve(import.meta.dirname, '../../src');

function collectTsFiles(dir: string): string[] {
  const entries = readdirSync(dir);
  const files: string[] = [];
  for (const entry of entries) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      files.push(...collectTsFiles(full));
    } else if (full.endsWith('.ts')) {
      files.push(full);
    }
  }
  return files;
}

function extractImportSpecifiers(source: string): string[] {
  const specifiers: string[] = [];
  const regex = /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(source)) !== null) {
    if (match[1]) specifiers.push(match[1]);
  }
  return specifiers;
}

describe('Architecture layer boundaries', () => {
  it('domain layer stays 100% pure TypeScript with zero outer/framework/env imports', () => {
    const domainFiles = collectTsFiles(join(SERVER_SRC, 'domain'));
    expect(domainFiles.length).toBeGreaterThan(0);

    for (const file of domainFiles) {
      const content = readFileSync(file, 'utf8');
      const imports = extractImportSpecifiers(content);
      const rel = relative(SERVER_SRC, file);

      expect(content, `${rel} must not access process.env`).not.toMatch(/\bprocess\.env\b/);

      for (const spec of imports) {
        const isRelativeInsideDomain = spec.startsWith('./');
        const isSafeSibling =
          spec.startsWith('../') &&
          !spec.includes('application') &&
          !spec.includes('infrastructure') &&
          !spec.includes('transport') &&
          !spec.includes('main');

        expect(
          isRelativeInsideDomain || isSafeSibling,
          `${rel} has forbidden import "${spec}" in domain layer`,
        ).toBe(true);
      }
    }
  });

  it('application layer depends only on domain and application/ports', () => {
    const appFiles = collectTsFiles(join(SERVER_SRC, 'application'));
    expect(appFiles.length).toBeGreaterThan(0);

    const forbiddenPackages = new Set([
      'express',
      'pg',
      'ioredis',
      'bullmq',
      '@prisma/client',
      'pino',
      'pino-http',
      'ws',
      'dotenv',
      'jsonwebtoken',
      'swagger-ui-express',
      'zod',
      'fast-xml-parser',
    ]);

    for (const file of appFiles) {
      const content = readFileSync(file, 'utf8');
      const imports = extractImportSpecifiers(content);
      const rel = relative(SERVER_SRC, file);

      for (const spec of imports) {
        expect(
          forbiddenPackages.has(spec),
          `${rel} must not import framework/infra package "${spec}"`,
        ).toBe(false);
        expect(spec, `${rel} must not import infrastructure`).not.toMatch(/infrastructure/);
        expect(spec, `${rel} must not import transport`).not.toMatch(/transport/);
        expect(spec, `${rel} must not import main`).not.toMatch(/\bmain(\.js)?$/);
      }
    }
  });
});
