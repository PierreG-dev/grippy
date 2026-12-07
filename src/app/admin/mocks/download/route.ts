import { legacyJson, requireSession } from "@/lib/http";
import { legacyMocksObject } from "@/lib/routes";

// Lien « Télécharger mocks.json » de l'ancienne interface (cassé en production) : réparé.
export async function GET() {
  return (
    (await requireSession()) ??
    legacyJson(legacyMocksObject(), 200, { "Content-Disposition": `attachment; filename=grippy-mocks-${new Date().toISOString().slice(0, 10)}.json` })
  );
}
