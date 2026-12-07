import { deleteFile } from "@/lib/files";
import { hasApiToken, legacyJson, unauthorized } from "@/lib/http";
import { secureFilename } from "@/lib/werkzeug";

// Utilisé par learn pour remplacer un logo, un PDF…
export async function DELETE(request: Request, ctx: RouteContext<"/api/delete/[name]">) {
  if (!hasApiToken(request)) return unauthorized();
  const { name } = await ctx.params;
  if (deleteFile(secureFilename(name))) return legacyJson({ message: "File deleted" });
  return legacyJson({ error: "File not found" }, 404);
}
