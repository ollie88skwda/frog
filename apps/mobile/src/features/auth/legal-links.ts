// Mirrors apps/web/src/lib/legal.ts. Public pages (no auth) are served by the web app.
export const SUPPORT_EMAIL = "niobium.co+frog@gmail.com";
export const LEGAL_UPDATED = "December 1, 2026";
export const PUBLIC_ORIGIN = "https://frog.olivernguyen.com";
export const LEGAL = { privacy: `${PUBLIC_ORIGIN}/privacy`, support: `${PUBLIC_ORIGIN}/support`, issues: "https://github.com/ollie88skwda/frog/issues/new" } as const;
