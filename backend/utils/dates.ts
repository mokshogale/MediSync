export function nowIso(): string {
  return new Date().toISOString();
}

export function formatTime12hIst(date: Date): string {
  return date.toLocaleTimeString('en-US', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = Date.parse(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed)) return false;
  return new Date(parsed).toISOString().slice(0, 10) === value;
}

/**
 * Parses "10:30 AM" or "04:15 PM" into minutes from midnight [0..1439].
 * Returns null if format is invalid.
 */
export function parseSlotMinutes(slotTime: string): number | null {
  const m = slotTime.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = Number(m[2]);
  const ampm = m[3].toUpperCase();
  if (hour < 1 || hour > 12 || minute < 0 || minute > 59) return null;
  if (ampm === 'AM') {
    if (hour === 12) hour = 0;
  } else {
    if (hour !== 12) hour += 12;
  }
  return hour * 60 + minute;
}

/**
 * Generates deterministic 5-minute time bucket keys for [startMin, startMin + durationMin).
 * Also includes the legacy exact slot label key if exactLabel is provided.
 */
export function computeSlotBucketKeys(
  aptDate: string,
  slotTime: string,
  durationMin: number
): string[] {
  const startMin = parseSlotMinutes(slotTime);
  if (startMin === null) {
    return [`${aptDate}|${slotTime.trim()}`];
  }
  const safeDuration = Math.max(5, Math.min(180, durationMin || 15));
  const keys: string[] = [];
  for (let m = startMin; m < startMin + safeDuration; m += 5) {
    const bucket = Math.floor(m / 5) * 5;
    keys.push(`${aptDate}|B:${bucket}`);
  }
  return keys;
}

export interface PaginationParams {
  page: number;
  limit: number;
  offset: number;
}

export function parsePagination(
  query: Record<string, unknown>,
  defaultLimit = 25,
  maxLimit = 100
): PaginationParams {
  const rawPage = Number(query.page);
  const rawLimit = Number(query.limit);
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const limit =
    Number.isFinite(rawLimit) && rawLimit >= 1
      ? Math.min(Math.floor(rawLimit), maxLimit)
      : defaultLimit;
  return { page, limit, offset: (page - 1) * limit };
}
