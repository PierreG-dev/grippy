import { resolveMock } from "@/lib/mock-engine";
import { routeMap } from "@/lib/routes";
import { flask404, rawResponse } from "@/lib/http";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function handle(request: Request) {
  const url = new URL(request.url);
  // En production, un « / » encodé dans le chemin n'atteint jamais l'application.
  if (/%2f/i.test(url.pathname)) return flask404();

  const result = resolveMock(routeMap(), request.method, url.pathname, url.searchParams);
  if (result.delayMs) await sleep(result.delayMs);

  return rawResponse(result.body, {
    status: result.status,
    head: request.method === "HEAD",
    headers: { "Content-Type": result.contentType, ...CORS, ...result.headers },
  });
}

export const GET = handle;
export const POST = handle;
export const HEAD = handle;

export function OPTIONS() {
  return rawResponse("", { headers: { "Content-Type": "text/html; charset=utf-8", ...CORS } });
}
