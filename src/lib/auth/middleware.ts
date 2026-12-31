import { createMiddleware } from "@tanstack/react-start";

/** Said in the page when the server no longer knows who asks. */
export const SESSION_OVER = "grafiatris:session-over";

/** Who asks, by their session, in `context.userId`. Without one it throws, and nothing runs. */
export const authMiddleware = createMiddleware({ type: "function" })
  .client(async ({ next }) => {
    try {
      return await next();
    } catch (error) {
      if (error instanceof Error && error.message === "Unauthorized")
        window.dispatchEvent(new Event(SESSION_OVER));
      throw error;
    }
  })
  .server(async ({ next }) => {
    // Only through .server modules: this file is in the browser too.
    const { assertSameSiteRequest } = await import("./isolation.server");
    const { requireUserId } = await import("./verify.server");
    assertSameSiteRequest();
    return next({ context: { userId: await requireUserId() } });
  });
