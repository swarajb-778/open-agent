import mongoose from 'mongoose';
import { createClient } from 'redis';
import { createApp } from './app.js';
import { config } from './config/env.js';
import { RedisRateLimitStore } from './middleware/apiRateLimit.middleware.js';
import { logJson } from './middleware/requestId.middleware.js';

/**
 * Creates the Redis client for the API rate limiter. Startup does not wait for Redis:
 * the client reconnects in the background, and commands fail at once while it is
 * offline, so the limiter lets requests through instead of making them wait.
 */
function createRedisClient() {
  const client = createClient({ url: config.redisUrl, disableOfflineQueue: true });
  let offline = false;
  // The client emits an error on every reconnect attempt, so log once per outage.
  client.on('error', (error: unknown) => {
    if (offline) return;
    offline = true;
    logJson('warn', { event: 'redis_unavailable', errorName: error instanceof Error ? error.name : typeof error });
  });
  client.on('ready', () => {
    offline = false;
    logJson('info', { event: 'redis_ready' });
  });
  void client.connect().catch(() => undefined);
  return client;
}

/** Connects to MongoDB, starts HTTP, and closes resources on termination. */
async function main() {
  await mongoose.connect(config.mongoUri);
  const redis = createRedisClient();
  const server = createApp({ rateLimitStore: new RedisRateLimitStore(redis) }).listen(config.port, () => {
    console.info(`Server listening on port ${config.port}`);
  });

  const shutdown = () => {
    server.close(() => {
      void mongoose.disconnect();
      redis.destroy();
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

process.on('unhandledRejection', (error) => {
  console.error(error);
  process.exit(1);
});
process.on('uncaughtException', (error) => {
  console.error(error);
  process.exit(1);
});

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
