/** Live mode needs both Convex and Clerk. Without them the app runs as a demo saved in the browser. */
export const CONVEX_URL = process.env.NEXT_PUBLIC_CONVEX_URL;
export const CLERK_KEY = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
export const LIVE = Boolean(CONVEX_URL && CLERK_KEY);
