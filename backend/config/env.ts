import crypto from 'node:crypto';
import path from 'node:path';

export interface AppConfig {
  nodeEnv: string;
  isProduction: boolean;
  port: number;
  dbPath: string;
  sessionSecret: string;
  sessionTtlMs: number;
  resetTokenTtlMs: number;
  demoLoginEnabled: boolean;
  defaultFacilityDate: string;
  defaultTenantId: string;
  corsOrigins: string[];
  rateLimitMaxAuth: number;
  rateLimitMaxBooking: number;
}

const fallbackEphemeralSecret = crypto.randomBytes(32).toString('hex');

export function loadConfig(): AppConfig {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const isProduction = nodeEnv === 'production';

  const envSecret = process.env.SESSION_SECRET?.trim();
  if (isProduction && (!envSecret || envSecret.length < 32)) {
    throw new Error('SESSION_SECRET (>= 32 chars) must be set in production.');
  }

  // Fail closed in production unless explicitly enabled
  const demoLoginEnabled =
    process.env.DISABLE_DEMO_LOGIN === 'true'
      ? false
      : isProduction
      ? process.env.ENABLE_DEMO_LOGIN === 'true'
      : process.env.ENABLE_DEMO_LOGIN !== 'false';

  const corsRaw = process.env.CORS_ORIGIN || '';
  const corsOrigins = corsRaw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    nodeEnv,
    isProduction,
    port: Number(process.env.PORT || 3000),
    dbPath: process.env.MEDISYNC_DB_PATH || path.resolve(process.cwd(), 'medisync.db'),
    sessionSecret: envSecret || fallbackEphemeralSecret,
    sessionTtlMs: 12 * 60 * 60 * 1000,
    resetTokenTtlMs: 15 * 60 * 1000,
    demoLoginEnabled,
    defaultFacilityDate: process.env.DEFAULT_FACILITY_DATE || '2026-12-03',
    defaultTenantId: 'arogya-nashik',
    corsOrigins,
    rateLimitMaxAuth: Number(process.env.RATE_LIMIT_MAX_AUTH || 20),
    rateLimitMaxBooking: Number(process.env.RATE_LIMIT_MAX_BOOKING || 30),
  };
}

export const config = loadConfig();
