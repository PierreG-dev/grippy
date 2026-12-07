import { requireSession } from "@/lib/http";
import { legacyCreateMock } from "@/lib/legacy-mocks";

export async function POST(request: Request) {
  return (await requireSession()) ?? legacyCreateMock(request);
}
