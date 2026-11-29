import type { NextConfig } from "next";

// hr.rdcc.ai serves this app under /margdarshan. Next bakes basePath into the
// bundle at build time, so BASE_PATH is a Docker build arg as well as a runtime
// variable. Blank (local development, the Railway test bed) serves from "/".
const basePath = process.env.BASE_PATH || "";

const nextConfig: NextConfig = {
  ...(basePath ? { basePath } : {}),
  env: {
    // <Link> and router.push add basePath themselves; fetch(), <img src> and
    // hand-built URLs do not, so client code prefixes them with this.
    NEXT_PUBLIC_BASE_PATH: basePath,
  },
};

export default nextConfig;
