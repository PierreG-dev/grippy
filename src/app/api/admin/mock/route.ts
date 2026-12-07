import { hasApiToken, unauthorized } from "@/lib/http";
import { legacyCreateMock } from "@/lib/legacy-mocks";

export function POST(request: Request) {
  if (!hasApiToken(request)) return unauthorized();
  return legacyCreateMock(request);
}
