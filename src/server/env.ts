import "server-only";
import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  // Auth.js: session-signing secret and the Google OAuth client. Server-only;
  // never logged or sent to the client.
  AUTH_SECRET: z.string().min(32),
  AUTH_GOOGLE_ID: z.string().min(1),
  AUTH_GOOGLE_SECRET: z.string().min(1),
  // "1" turns on the E2E-only sign-in route, and only outside production
  // (see test-sign-in.ts).
  E2E_TEST_AUTH: z.string().optional(),
  // Set by Vercel on every build and deployment.
  VERCEL: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | undefined;

/** Parsed environment. Throws (without echoing values) if anything is missing. */
export function getEnv(): Env {
  if (!cached) {
    const result = envSchema.safeParse(process.env);
    if (!result.success) {
      const names = result.error.issues.map((i) => i.path.join(".")).join(", ");
      throw new Error(`Invalid environment variables: ${names}`);
    }
    cached = result.data;
  }
  return cached;
}
