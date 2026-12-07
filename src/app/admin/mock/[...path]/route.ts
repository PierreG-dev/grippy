import { requireSession } from "@/lib/http";
import { legacyDeleteMock } from "@/lib/legacy-mocks";

export async function DELETE(_request: Request, ctx: RouteContext<"/admin/mock/[...path]">) {
  return (await requireSession()) ?? legacyDeleteMock((await ctx.params).path);
}
