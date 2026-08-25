/**
 * DEV-MODE AUTH STAND-IN.
 *
 * This is NOT the production auth mechanism. Section 7 / Section 10 call for
 * Google Workspace SSO restricted to the ISB email domain (via NextAuth's
 * GoogleProvider, `hd` param set to the confirmed domain). Standing that up
 * requires a real Google Cloud OAuth client + confirmation of ISB's actual
 * Workspace domain and tenant — both are things only ISB's IT team can
 * provide, so they're out of reach inside this build session.
 *
 * What's here instead: a plain "pick a user" login screen that sets an
 * httpOnly cookie with the chosen user's id. Every route/permission check
 * downstream reads `getCurrentUser()`, so swapping this out for real SSO
 * later is a single-file change — nothing else in the app needs to know
 * how the session was established.
 *
 * TO SWAP IN GOOGLE SSO LATER:
 *   1. `npm install next-auth`
 *   2. Configure GoogleProvider with hd: process.env.ALLOWED_EMAIL_DOMAIN
 *   3. Replace the body of getCurrentUser() below with a call to
 *      NextAuth's getServerSession(), looking up the User row by the
 *      session's email instead of by cookie.
 */
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE_NAME as SESSION_COOKIE } from "@/lib/constants";

export async function getCurrentUser() {
  const cookieStore = await cookies();
  const userId = cookieStore.get(SESSION_COOKIE)?.value;
  if (!userId) return null;
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || !user.active) return null;
  return user;
}

export async function setCurrentUser(userId: string) {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, userId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function clearCurrentUser() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
}

