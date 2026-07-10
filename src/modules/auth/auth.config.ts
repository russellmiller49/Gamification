import type { NextAuthConfig } from "next-auth";

/**
 * Base Auth.js configuration, kept free of Node-native imports (Prisma,
 * argon2) so it stays importable from any runtime; the Credentials provider
 * is added in auth.ts. The route proxy does NOT use next-auth's middleware
 * wrapper (see src/proxy.ts for why).
 */
export const authConfig = {
  pages: {
    signIn: "/login",
  },
  session: {
    // Credentials sign-in requires JWT sessions; with a single creator there
    // is no revocation-list requirement yet.
    strategy: "jwt",
  },
  callbacks: {
    jwt({ token, user }) {
      if (user?.id) {
        token.creatorId = user.id;
      }
      return token;
    },
    session({ session, token }) {
      if (typeof token.creatorId === "string") {
        session.user.id = token.creatorId;
      }
      return session;
    },
  },
  providers: [],
} satisfies NextAuthConfig;
