export { default } from "next-auth/middleware";

// Everything except the login page, NextAuth routes and static assets requires a session.
export const config = {
  matcher: ["/((?!login|api/auth|_next/static|_next/image|favicon.ico).*)"],
};
