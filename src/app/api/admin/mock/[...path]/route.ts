import { hasApiToken, unauthorized } from "@/lib/http";
import { legacyDeleteMock } from "@/lib/legacy-mocks";

export async function DELETE(request: Request, ctx: RouteContext<"/api/admin/mock/[...path]">) {
  if (!hasApiToken(request)) return unauthorized();
  return legacyDeleteMock((await ctx.params).path);
}
