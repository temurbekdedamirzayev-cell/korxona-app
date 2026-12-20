import { NextResponse, type NextRequest } from "next/server";

/**
 * Optimistic gate only (cookie presence). Real authorisation happens server-side
 * in getCompanyContext / requireSuperAdmin and in Postgres RLS.
 */
const PUBLIC = ["/", "/login", "/register"];

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const hasSession = req.cookies.has("kx_session");
  if (!hasSession && !PUBLIC.includes(pathname)) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:png|svg|jpg|ico|webp)$).*)"],
};
