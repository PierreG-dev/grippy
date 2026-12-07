import { SESSION_COOKIE } from "@/lib/auth";
import { flaskRedirect } from "@/lib/http";

export function GET() {
  const res = flaskRedirect("/login");
  res.headers.append("Set-Cookie", `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
  return res;
}
