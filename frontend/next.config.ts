import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  // A self-contained server for the Docker image; Vercel and `next start` don't use it.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  // The preview image route reads its fonts from disk.
  outputFileTracingIncludes: { "/og/[key]": ["./assets/fonts/*.ttf"] },
  turbopack: {
    root: path.join(__dirname),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
