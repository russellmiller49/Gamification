import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { z } from "zod";

import { prisma } from "@/lib/prisma";
import { authConfig } from "@/modules/auth/auth.config";
import { verifyPassword } from "@/modules/auth/password";

const credentialsSchema = z.object({
  email: z.email(),
  password: z.string().min(1),
});

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const parsed = credentialsSchema.safeParse(credentials);
        if (!parsed.success) {
          return null;
        }
        const creator = await prisma.creator.findUnique({
          where: { email: parsed.data.email.toLowerCase() },
        });
        if (!creator) {
          return null;
        }
        const valid = await verifyPassword(
          creator.passwordHash,
          parsed.data.password,
        );
        if (!valid) {
          return null;
        }
        return { id: creator.id, email: creator.email, name: creator.name };
      },
    }),
  ],
});
