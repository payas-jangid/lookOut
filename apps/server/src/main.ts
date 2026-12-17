import { startServer } from './bootstrap.js';

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
