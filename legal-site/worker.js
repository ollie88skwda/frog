// The only thing served at frog.olivernguyen.com since the website was retired
// (2026-12-23, docs/DECISIONS.md). The iPhone app links /privacy and /support
// (apps/mobile/src/features/auth/legal-links.ts) and App Store Connect lists
// both plus /. The wording mirrors the app's own screens
// (apps/mobile/src/features/settings/InfoScreens.tsx): change them together.
// Deploy: bunx wrangler deploy -c legal-site/wrangler.jsonc

const UPDATED = "December 1, 2026";
const MAIL = "niobium.co+frog@gmail.com";
const MAIL_LINK = `<a href="mailto:${MAIL}">${MAIL}</a>`;

const CSS = `:root{color-scheme:light dark;--bg:#fcf9f4;--ink:#211816;--soft:#5d4f4a;--link:#386134;--btn:#ece5da}
@media (prefers-color-scheme:dark){:root{--bg:#191513;--ink:#ece7df;--soft:#c4bcb4;--link:#a3cb9e;--btn:#292421}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--soft);font:16px/1.6 system-ui,-apple-system,sans-serif;-webkit-text-size-adjust:100%;overflow-wrap:break-word}
main{max-width:40rem;margin:0 auto;padding:max(24px,env(safe-area-inset-top)) 16px 48px}
h1,h2,.name{color:var(--ink);line-height:1.3}
h1{font-size:24px;margin:24px 0 4px}
h2{font-size:17px;margin:24px 0 4px}
p{margin:8px 0}
a{color:var(--link)}
.name{font-weight:600}
.date{font-size:13px}
nav{display:flex;flex-wrap:wrap;gap:8px;margin-top:32px}
nav a{display:inline-flex;align-items:center;min-height:44px;padding:0 16px;border-radius:12px;background:var(--btn);color:var(--ink);text-decoration:none;font-weight:600}`;

const page = (title, body) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${title}</title>
<style>${CSS}</style>
</head>
<body>
<main>
<div class="name">Frog for iPhone</div>
${body}
<nav><a href="/privacy">Privacy policy</a><a href="/support">Support</a></nav>
</main>
</body>
</html>
`;

const section = (heading, text) => `<h2>${heading}</h2>\n<p>${text}</p>`;
const dated = (title) =>
  `<h1>${title}</h1>\n<p class="date">Updated ${UPDATED}</p>`;

const RETIRED = page(
  "Frog website retired",
  `<h1>This website is retired</h1>
<p>Frog is now an iPhone app only. The website no longer runs.</p>`,
);

const PRIVACY = page(
  "Frog privacy policy",
  [
    dated("Privacy policy"),
    `<p>Frog is a training lab notebook. This page says what it keeps, who handles it, and how to delete it. Questions: ${MAIL_LINK}.</p>`,
    section(
      "What Frog stores",
      "The training you log (exercises, sets, reps, weights, effort, notes, workout photos you attach) and the conditions you choose to record (sleep, bodyweight, caffeine, stress and similar, plus any body measurements). Your account identifiers (name, email, and your sign-in method) are held by our sign-in provider. Frog reads no contacts, location, or health-app data.",
    ),
    section(
      "How it is used",
      "Only to run the app for you: showing your history and computing the statistics and findings on your own data. We do not sell your data, show ads, or track you across other apps or sites. There is no third-party analytics or advertising code in the app.",
    ),
    section(
      "Who handles it",
      "Convex stores your training data. Clerk handles sign-in (email, Google, or Sign in with Apple). Each acts as a processor for Frog and sees data only to provide that service.",
    ),
    section(
      "Your controls",
      `Export everything any time from Settings, Export your data. Delete your account from Settings, Account: your training data, photos and sign-in record are erased and cannot be recovered. If you cannot open the app, email ${MAIL_LINK} from the address on the account and we will delete it.`,
    ),
    section(
      "Notifications",
      "The iPhone app can show a local reminder when your rest between sets is over. It is off by default, runs on your phone, and sends nothing to a server.",
    ),
    section(
      "Children and changes",
      "Frog is not directed at children under 13. If this policy changes materially the date above changes and the app shows the update.",
    ),
  ].join("\n"),
);

const SUPPORT = page(
  "Frog support",
  [
    dated("Support"),
    section(
      "Contact",
      `Stuck or something looks wrong? Email ${MAIL_LINK} with your phone model and iOS version and we will reply. Never send your password.`,
    ),
    section(
      "Sign-in trouble",
      "Use the same method you signed up with (email and password, Google, or Apple). Forgot your password? Use Forgot password on the sign-in screen: it sends a 6-digit code, check spam if it does not arrive.",
    ),
    section(
      "My workouts are missing",
      "Frog saves on your phone first and syncs when you are online. Check you are signed in to the same account, then pull the app back to the front.",
    ),
    section(
      "Rest reminders do not show",
      "In Settings, Workout, turn on Rest reminder, then allow notifications for Frog in iPhone Settings, Notifications.",
    ),
    section(
      "Delete my account and data",
      `Open Frog, go to You, Settings, Account, tap Delete account, type DELETE and confirm. Or email ${MAIL_LINK} from your account address.`,
    ),
  ].join("\n"),
);

// Replaces the old app-shell service worker at the same path, so browsers that
// visited before drop their cached copy of the app. It deletes caches and
// unregisters; it leaves localStorage alone and does not reload open tabs.
const SERVICE_WORKER = `self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
      .then(() => self.registration.unregister()),
  );
});
`;

const HTML = "text/html; charset=utf-8";
const ROUTES = {
  "/": [200, RETIRED, HTML],
  "/privacy": [200, PRIVACY, HTML],
  "/support": [200, SUPPORT, HTML],
  "/sw.js": [200, SERVICE_WORKER, "text/javascript; charset=utf-8"],
};

export default {
  fetch(request) {
    const path = new URL(request.url).pathname.replace(/(.)\/+$/, "$1");
    const [status, body, type] = Object.hasOwn(ROUTES, path)
      ? ROUTES[path]
      : [410, RETIRED, HTML];
    return new Response(request.method === "HEAD" ? null : body, {
      status,
      headers: {
        "content-type": type,
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      },
    });
  },
};
