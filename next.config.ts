import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";
// Google's "I'm not a robot" box on the sign-in pages (lib/recaptcha): on when both keys are set.
const robotCheck = !!process.env.RECAPTCHA_SITE_KEY?.trim() && !!process.env.RECAPTCHA_SECRET_KEY?.trim();

/**
 * Browser protections, sent with every page.
 *
 * The Content-Security-Policy lets pages load scripts, styles, pictures and data only
 * from this site (and Google's robot check, when it is on). Inline scripts stay allowed because the pages are partly prepared in
 * advance, and Next.js needs them to fill in the live parts.
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}${robotCheck ? " https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/" : ""}`,
  ...(robotCheck ? ["frame-src https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/"] : []),
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self'${isDev ? " ws: wss:" : ""}${robotCheck ? " https://www.google.com/recaptcha/" : ""}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  // No other site may show these pages inside its own (older browsers read this one).
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // The microphone only for this site's own pages: the owner can talk to the agent.
  { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // Keep the dashboard and portals out of Google and other search engines.
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  // false: a link the mouse or finger reaches loads the whole page, live data included.
  // (With true, live data always waits for the click.) See components/quick-link.
  partialPrefetching: false,
  experimental: {
    // A tab opened (or loaded ahead) in the last minute shows at once when it is opened
    // again. Saving anything clears this, so your own changes always show.
    staleTimes: { dynamic: 60, static: 60 },
    // Menu links load their page when the mouse or finger reaches them (components/quick-link).
    dynamicOnHover: true,
    // A photo put into a sheet cell is sent to the server (shrunk first, under 4 MB; Vercel takes 4.5).
    serverActions: { bodySizeLimit: "4mb" },
  },
  poweredByHeader: false,
  headers: async () => [{ source: "/(.*)", headers: securityHeaders }],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
