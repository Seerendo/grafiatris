/**
 * Better Auth on the server: accounts of this installation and nothing else. They are made by
 * whoever runs it (server/accounts.ts), never over HTTP. Never import it in the browser.
 */
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { tanstackStartCookies } from "better-auth/tanstack-start";
import { Pool } from "pg";
import { getPglite, getSql } from "../db";
import { pgliteDialect } from "./pglite-dialect";
import { loginOf, LONGEST_PASSWORD, SHORTEST_PASSWORD } from "@/domain/accounts";
import { ensureInstallSecrets } from "@/server/install-secrets";
import { counter, logActivity, refusedTooOften, requestIp } from "@/server/audit";

const env = (key: string): string | undefined => process.env[key]?.trim() || undefined;

/** A request that comes from the same address it goes to is of this site, whatever it is called. */
function sameSiteOrigin(request?: Request): string | null {
  const origin = request?.headers.get("origin");
  if (!origin) return null;
  const forwarded = request?.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = (forwarded || request?.headers.get("host") || "").toLowerCase();
  try {
    return host && new URL(origin).host.toLowerCase() === host ? origin : null;
  } catch {
    return null;
  }
}

const HOURS = 60 * 60;

/** Ten a minute, for an account that exists and for one that does not. */
const triedTooOften = counter(10);

function build() {
  ensureInstallSecrets();
  const url = env("GRAFIATRIS_URL");
  return betterAuth({
    baseURL: url ?? {
      allowedHosts: ["localhost", "127.0.0.1", "[::1]"],
      protocol: "auto" as const,
      fallback: "http://localhost:8090",
    },
    secret: env("GRAFIATRIS_AUTH_SECRET"),
    database: env("DATABASE_URL")
      ? new Pool({ connectionString: env("DATABASE_URL"), max: 5 })
      : { dialect: pgliteDialect(() => getPglite()), type: "postgres" as const },
    trustedOrigins: (request?: Request) => [...(url ? [url] : []), sameSiteOrigin(request)],
    advanced: { cookiePrefix: "grafiatris" },
    // A shift, and no longer: it is not kept alive by itself.
    session: {
      expiresIn: 12 * HOURS,
      disableSessionRefresh: true,
      cookieCache: { enabled: false },
    },
    emailAndPassword: {
      enabled: true,
      autoSignIn: false,
      minPasswordLength: SHORTEST_PASSWORD,
      maxPasswordLength: LONGEST_PASSWORD,
    },
    // A whole hospital comes in from one address: what is tried on one account is counted apart.
    rateLimit: { customRules: { "/sign-in/email": { window: 60, max: 60 } } },
    databaseHooks: {
      session: {
        create: {
          before: async (session) => {
            const sql = await getSql();
            const [open] = await sql`
              select 1 from app_person where user_id = ${session.userId} and active`;
            return open ? undefined : false;
          },
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/sign-in/email") return;
        if (triedTooOften(String((ctx.body as { email?: unknown })?.email ?? "")))
          throw new APIError("TOO_MANY_REQUESTS");
      }),
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/sign-in/email") return;
        const failed = ctx.context.returned instanceof APIError;
        const ip = ctx.request ? requestIp(ctx.request) : "";
        if (failed && refusedTooOften(ip)) return;
        const login = loginOf(String((ctx.body as { email?: unknown })?.email ?? ""));
        const user = ctx.context.newSession?.user;
        await logActivity(await getSql(), {
          actorId: user?.id,
          actorName: user?.name ?? login,
          area: "Sesión",
          outcome: failed ? "denied" : "ok",
          message: failed ? "Ingreso rechazado" : "Ingresó",
          ip,
        });
      }),
    },
    plugins: [tanstackStartCookies()],
  });
}

type Auth = ReturnType<typeof build>;
const kept = globalThis as typeof globalThis & { __grafiatrisAuth__?: Auth };

export async function getAuth(): Promise<Auth> {
  await getSql();
  return (kept.__grafiatrisAuth__ ??= build());
}
