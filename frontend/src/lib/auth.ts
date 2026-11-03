import type { NextAuthOptions } from "next-auth";
import GoogleProvider from "next-auth/providers/google";

const BACKEND_URL = process.env.BACKEND_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export const authOptions: NextAuthOptions = {
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    }),
  ],
  session: { strategy: "jwt", maxAge: 7 * 24 * 3600 }, // matches backend session lifetime
  pages: { signIn: "/login", error: "/login" },
  callbacks: {
    /**
     * After Google OAuth succeeds, hand the Google ID token to our backend, which verifies it
     * with Google and returns its own session token. Sign-in is refused if that fails.
     */
    async signIn({ account, user }) {
      if (account?.provider !== "google" || !account.id_token) return false;
      try {
        const res = await fetch(`${BACKEND_URL}/api/auth/google`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idToken: account.id_token }),
        });
        if (!res.ok) return false;
        const data = (await res.json()) as { token: string };
        user.backendToken = data.token;
        return true;
      } catch {
        return false;
      }
    },
    async jwt({ token, user }) {
      if (user?.backendToken) token.backendToken = user.backendToken;
      return token;
    },
    async session({ session, token }) {
      session.backendToken = token.backendToken;
      return session;
    },
  },
};
