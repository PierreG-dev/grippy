// Limitation des essais de connexion, en mémoire (un seul processus sur le VPS).

const WINDOW_MS = 15 * 60_000;
const MAX_FAILURES = 8;

const globalForLimit = globalThis as unknown as { grippyLoginFailures?: Map<string, number[]> };
const failures = (globalForLimit.grippyLoginFailures ??= new Map<string, number[]>());

function recent(key: string) {
  const now = Date.now();
  const list = (failures.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  failures.set(key, list);
  return list;
}

/** Secondes avant de pouvoir réessayer, ou 0. */
export function retryAfter(key: string): number {
  const list = recent(key);
  return list.length >= MAX_FAILURES ? Math.ceil((list[0] + WINDOW_MS - Date.now()) / 1000) : 0;
}

export function recordFailure(key: string) {
  recent(key).push(Date.now());
}

export function clearFailures(key: string) {
  failures.delete(key);
}

export function clientKey(request: Request) {
  return request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
}
