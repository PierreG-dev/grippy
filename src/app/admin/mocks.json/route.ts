import { legacyJson, requireSession } from "@/lib/http";
import { legacyMocksObject } from "@/lib/routes";

export async function GET() {
  return (await requireSession()) ?? legacyJson(legacyMocksObject());
}
