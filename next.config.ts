import type { NextConfig } from "next";

// These have no runtime fallback (see ApiConstants.ts / recaptcha.ts) — every
// page depends on the API base URL and reCAPTCHA silently no-ops without a
// site key, so fail the build/dev server up front instead of shipping a
// bundle that throws for every visitor.
const REQUIRED_ENV_VARS = [
  "NEXT_PUBLIC_API_STAGING_BASE_URL",
  "NEXT_PUBLIC_RECAPTCHA_SITE_KEY",
] as const;

const missingEnvVars = REQUIRED_ENV_VARS.filter((key) => !process.env[key]);
if (missingEnvVars.length > 0) {
  throw new Error(
    `Missing required environment variable(s): ${missingEnvVars.join(", ")}. Set them in .env before running dev/build.`,
  );
}

const nextConfig: NextConfig = {
  output: "standalone",
  // Dev only: lets phones on the same Wi-Fi load the dev server through this
  // machine's LAN IP. Update it if the router assigns a different address.
  allowedDevOrigins: ["192.168.1.74"],
  // /marketplace was renamed to /realty (nav/metadata already said "Realty";
  // the URL hadn't caught up) — redirect old links/bookmarks instead of
  // 404ing them. Query params (e.g. ?property=slug) carry over automatically.
  async redirects() {
    return [
      { source: "/marketplace", destination: "/realty", permanent: true },
    ];
  },
  experimental: {
    serverActions: {
      // Every API call (including file uploads) is routed through the
      // serverFetch Server Action (see src/services/serverFetch.ts) so the
      // backend host is never called directly from the browser. Property
      // photos are allowed up to 10MB each (ImagesStep.tsx) plus multipart
      // overhead, so the default 1MB action body limit is raised to match.
      bodySizeLimit: "15mb",
    },
  },
};

export default nextConfig;
