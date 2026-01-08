import Redis from "ioredis";

let client: Redis | null = null;

function createClientInstance(): Redis | null {
  if (client) return client;
  const url = process.env.REDIS_URL;
  if (!url) return null;

  client = new Redis(url, {
    maxRetriesPerRequest: 5,
    // Allow commands to be queued while Redis is offline so the app
    // doesn't throw when Redis is temporarily unavailable.
    enableOfflineQueue: true,
    // Use lazyConnect so the client won't actively try to connect
    // until the first command is issued (helps in serverless environments).
    lazyConnect: true,
    // Optional: retry strategy to reconnect automatically
    retryStrategy(times) {
      const delay = Math.min(times * 50, 2000);
      return delay;
    },
  });

  client.on("connect", () => {
    console.log("Connected to Redis successfully!");
  });

  client.on("error", (error) => {
    console.error("Failed to connect to Redis:", error);
  });

  return client;
}

export function getRedis(): Redis {
  const c = createClientInstance();
  if (!c) throw new Error("REDIS_URL is not set or Redis failed to initialize.");
  return c;
}

// Default export is a proxy that forwards method calls to the underlying ioredis instance.
// It delays initialization until a method is actually used, preventing connection attempts at import time.
const proxy = new Proxy(
  {},
  {
    get(_target, prop: string | symbol) {
      if (prop === 'getRawClient') return createClientInstance;
      const c = createClientInstance();
      if (!c) {
        throw new Error('REDIS_URL is not set; Redis client is unavailable in this environment. Use getRedis() in worker processes only.');
      }
      // @ts-ignore
      const value = (c as any)[prop];
      if (typeof value === 'function') {
        return (...args: any[]) => (value as Function).apply(c, args);
      }
      return value;
    },
  }
);

export default proxy as any;
