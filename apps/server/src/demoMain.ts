import { startServer } from './bootstrap.js';

startServer({ storageMode: 'memory', feedMode: 'mock' }).catch((err) => {
  console.error('Fatal demo server startup error:', err);
  process.exit(1);
});
