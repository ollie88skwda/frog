// App Store build flag (`VITE_APP_VARIANT=store`, set in .env.ios). Web and
// dev builds leave it unset and behave as before. The store build is
// email-only sign-in (guideline 4.8) and hides other users' shared exercises
// (guideline 1.2, UGC) instead of shipping report/block tooling.
export const STORE_BUILD = import.meta.env.VITE_APP_VARIANT === "store";
