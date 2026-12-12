import { createApp } from './app.js';
import { closeDb } from './config/db.js';
import { getEnv } from './config/env.js';
import { logger } from './config/logger.js';

const env = getEnv();
const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT, env: env.NODE_ENV }, 'Payroll API server listening');
});

async function shutdown(signal) {
  logger.info({ signal }, 'Shutting down server');
  const forceTimer = setTimeout(() => {
    logger.warn('Forced exit after shutdown timeout');
    process.exit(1);
  }, 10_000);
  forceTimer.unref();

  server.close(async () => {
    clearTimeout(forceTimer);
    await closeDb();
    process.exit(0);
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
