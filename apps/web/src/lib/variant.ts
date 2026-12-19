// App Store build flag (`VITE_APP_VARIANT=store`, set in .env.ios). Web and
// dev builds leave it unset and behave as before. The store build embeds
// email sign-up in-app and hides other users' shared exercises (guideline
// 1.2, UGC) instead of shipping report/block tooling. It shows Google again
// since 2026-12-13, which reopens guideline 4.8 (docs/APP-STORE.md).
export const STORE_BUILD = import.meta.env.VITE_APP_VARIANT === "store";
