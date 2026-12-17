import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettierConfig from 'eslint-config-prettier';

export default tseslint.config(
  {
    ignores: ['**/dist/**', '**/node_modules/**', '**/coverage/**', 'apps/web/**', 'load-tests/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.ts'],
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
      ],
    },
  },
  {
    files: ['apps/server/src/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'express', message: 'domain must not depend on HTTP frameworks.' },
            { name: 'pg', message: 'domain must not depend on database drivers.' },
            { name: 'ioredis', message: 'domain must not depend on Redis.' },
            { name: 'bullmq', message: 'domain must not depend on queue drivers.' },
            { name: '@prisma/client', message: 'domain must not depend on Prisma.' },
            { name: 'pino', message: 'domain must not depend on logging libraries.' },
            { name: 'pino-http', message: 'domain must not depend on HTTP logging.' },
            { name: 'ws', message: 'domain must not depend on WebSocket libraries.' },
            { name: 'dotenv', message: 'domain must not load environment files.' },
            { name: 'zod', message: 'domain must stay framework/validation-library free.' },
          ],
          patterns: [
            {
              group: [
                'node:*',
                'fs',
                'path',
                'http',
                'https',
                'net',
                'crypto',
                'os',
                'child_process',
                '../application*',
                '**/application/**',
                '../infrastructure*',
                '**/infrastructure/**',
                '../transport*',
                '**/transport/**',
                '../main*',
              ],
              message:
                'domain layer must remain pure TypeScript with zero outer-layer dependencies.',
            },
          ],
        },
      ],
      'no-restricted-properties': [
        'error',
        {
          object: 'process',
          property: 'env',
          message: 'domain must not read process.env directly.',
        },
      ],
    },
  },
  {
    files: ['apps/server/src/application/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'express', message: 'application must not depend on Express.' },
            { name: 'pg', message: 'application must not depend on database drivers.' },
            { name: 'ioredis', message: 'application must not depend on Redis.' },
            { name: 'bullmq', message: 'application must not depend on BullMQ.' },
            { name: '@prisma/client', message: 'application must not depend on Prisma.' },
            { name: 'pino', message: 'application must depend on LoggerPort, not Pino.' },
            { name: 'pino-http', message: 'application must not depend on HTTP middleware.' },
            { name: 'ws', message: 'application must not depend on ws.' },
            { name: 'dotenv', message: 'application must not load env files.' },
            { name: 'jsonwebtoken', message: 'application must depend on TokenServicePort.' },
            { name: 'swagger-ui-express', message: 'application must not depend on Swagger UI.' },
            { name: 'zod', message: 'application must stay transport-validation free.' },
            { name: 'fast-xml-parser', message: 'application must depend on FeedSourcePort.' },
          ],
          patterns: [
            {
              group: [
                '../infrastructure*',
                '**/infrastructure/**',
                '../transport*',
                '**/transport/**',
                '../main*',
              ],
              message: 'application layer may only depend on domain and application/ports.',
            },
          ],
        },
      ],
    },
  },
  prettierConfig,
);
