import type { NextConfig } from "next";
import path from "node:path";

const config: NextConfig = {
  // Shared logic lives in packages/core and the backend in ../../convex (see README).
  transpilePackages: ["@chatduka/core"],
  turbopack: { root: path.join(__dirname, "../..") },
  outputFileTracingRoot: path.join(__dirname, "../.."),
  // scripts/cpanel.sh sets this to make a self-contained copy for cPanel.
  output: process.env.STANDALONE ? "standalone" : undefined,
};
export default config;
