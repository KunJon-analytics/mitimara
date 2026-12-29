import * as z from "zod";

export const authResultSchema = z.object({
  accessToken: z.string(),
  referral: z.string().optional(),
  user: z.object({ uid: z.string(), username: z.string() }),
});

export type AuthResultSchema = z.infer<typeof authResultSchema>;

export const loginPayloadSchema = z.object({
  accessToken: z.string().min(1),
  referral: z.string().optional(),
});

export type LoginPayload = z.infer<typeof loginPayloadSchema>;

export const sessionSchema = z.object({
  username: z.string(),
  isLoggedIn: z.boolean(),
  id: z.string(),
  isAdmin: z.boolean(),
});

export type SessionData = z.infer<typeof sessionSchema>;

export const signInResponseSchema = sessionSchema.extend({
  sessionToken: z.string().min(1),
  expiresAt: z.number().optional(),
});

export type SignInResponse = z.infer<typeof signInResponseSchema>;

export function isSessionToken(
  token: string | null | undefined,
): token is string {
  return typeof token === "string" && token.startsWith("mm1.");
}

export const defaultSession: SessionData = {
  username: "",
  isLoggedIn: false,
  id: "",
  isAdmin: false,
};

export type LoginParams = { referral?: string; redirect?: string };
