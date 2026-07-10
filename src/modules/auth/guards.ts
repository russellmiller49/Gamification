import { redirect } from "next/navigation";

import { unauthorized } from "@/lib/errors";
import { auth } from "@/modules/auth/auth";

export interface CreatorContext {
  creatorId: string;
  email: string | null;
  name: string | null;
}

/**
 * Authorization gate for server actions and services. The proxy only guards
 * page navigation — every mutation must call this itself.
 */
export async function requireCreator(): Promise<CreatorContext> {
  const session = await auth();
  const creatorId = session?.user?.id;
  if (!creatorId) {
    throw unauthorized();
  }
  return {
    creatorId,
    email: session?.user?.email ?? null,
    name: session?.user?.name ?? null,
  };
}

/** Page-level variant: redirects to the sign-in page instead of throwing. */
export async function requireCreatorPage(): Promise<CreatorContext> {
  const session = await auth();
  const creatorId = session?.user?.id;
  if (!creatorId) {
    redirect("/login");
  }
  return {
    creatorId,
    email: session?.user?.email ?? null,
    name: session?.user?.name ?? null,
  };
}
