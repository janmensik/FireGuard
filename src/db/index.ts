import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

const TRANSIENT_POOL_ERROR_CODES = new Set([
  'ECONNRESET',
  'ETIMEDOUT',
  'EPIPE',
  '57P01', // admin_shutdown (e.g. Cloud SQL scale-to-zero)
  '57P02', // crash_shutdown
  '57P03', // cannot_connect_now
  '08003', // connection_does_not_exist
  '08006', // connection_failure
]);

function isTransientIdleDisconnect(err: Error & { code?: string }): boolean {
  if (err.code && TRANSIENT_POOL_ERROR_CODES.has(err.code)) {
    return true;
  }
  const msg = err.message || '';
  return (
    msg.includes('Connection terminated unexpectedly') ||
    msg.includes('Connection terminated') ||
    msg.includes('Client has encountered a connection error') ||
    msg.includes('terminating connection due to administrator command')
  );
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env.SQL_HOST,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      max: 10,
      idleTimeoutMillis: 5000,
      connectionTimeoutMillis: 15000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
    });

    global._postgresPool.on('error', (err: Error & { code?: string }) => {
      // pg.Pool automatically evicts errored idle clients and reconnects on the next query.
      // Cloud SQL Developer instances scale to zero and terminate idle sockets routinely.
      if (isTransientIdleDisconnect(err)) {
        console.warn(`Idle SQL pool connection closed (${err.code || err.message}); pool will reconnect on next query.`);
        return;
      }
      console.error(`Unexpected SQL pool error (${err.code || 'UNKNOWN'}): ${err.message}`);
    });
  }
  return global._postgresPool;
};

export const pool = createPool();

export const db = drizzle(pool, { schema });
