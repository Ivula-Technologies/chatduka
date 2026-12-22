import type { NextConfig } from "next";
import path from "node:path";

const config: NextConfig = {
  // Shared logic lives in packages/core and the backend in ../../convex (see README).
  transpilePackages: ["@chatduka/core"],
  turbopack: { root: path.join(__dirname, "../..") },
};
export default config;
