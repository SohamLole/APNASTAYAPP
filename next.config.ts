import type { NextConfig } from "next";

// Config loads before the HTTP listener. Do not depend on lazily loaded routes
// or build-time-inlined instrumentation to reject this production capability.
if (
  process.env.NODE_ENV === "production" &&
  process.env.APNASTAY_DEV_LOGIN_ENABLED === "true"
) {
  throw new Error(
    "APNASTAY_DEV_LOGIN_ENABLED must never be enabled in production.",
  );
}

const nextConfig: NextConfig = {
  images: {
    remotePatterns: process.env.CLOUDINARY_CLOUD_NAME
      ? [
          {
            protocol: "https",
            hostname: "res.cloudinary.com",
            pathname: `/${process.env.CLOUDINARY_CLOUD_NAME}/image/upload/**`,
            search: "",
          },
        ]
      : [],
  },
  // Tests can run beside the developer's preview; this changes output paths only.
  distDir:
    process.env.APNASTAY_E2E_OUTPUT === "1" ? ".local/cache/next-e2e" : ".next",
  // Produces the minimal server bundle consumed by the production container.
  output: "standalone",
  outputFileTracingIncludes: {
    "/api/admission/records/*": [
      "./public/brand/apnastay-logo.png",
      "./node_modules/@fontsource/manrope/files/manrope-latin-400-normal.woff",
      "./node_modules/@fontsource/manrope/files/manrope-latin-700-normal.woff",
      "./node_modules/@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-devanagari-400-normal.woff",
    ],
  },
  poweredByHeader: false,
  devIndicators: false,
  serverExternalPackages: ["@node-rs/argon2", "pg", "nodemailer"],
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-DNS-Prefetch-Control", value: "off" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
          { key: "Origin-Agent-Cluster", value: "?1" },
          { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), payment=()",
          },
          { key: "X-Frame-Options", value: "DENY" },
          ...(process.env.NODE_ENV === "production"
            ? [
                {
                  key: "Strict-Transport-Security",
                  value: "max-age=31536000; includeSubDomains",
                },
              ]
            : []),
        ],
      },
    ];
  },
};
export default nextConfig;
