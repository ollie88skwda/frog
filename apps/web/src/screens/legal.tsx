import { APP_NAME } from "@frog/core";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { FrogMark } from "@/components/frog-mark";
import { LEGAL_UPDATED, SUPPORT_EMAIL } from "@/lib/legal";

// Public privacy policy + support pages. Routed OUTSIDE <RequireAuth> (app.tsx)
// so App Review and the App Store listing can open them signed out, at
// /privacy and /support. Plain, honest copy: what Frog stores, who processes
// it, how to delete it.

function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-bg px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-12">
      <div className="mx-auto max-w-2xl">
        <div className="flex items-center gap-3">
          <FrogMark className="size-7" />
          <Link to="/" className="text-xs font-medium text-soft">
            {APP_NAME}
          </Link>
        </div>
        <h1 className="mt-6 text-xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-1 text-2xs text-faint">Updated {LEGAL_UPDATED}</p>
        <div className="mt-4 space-y-6 text-sm leading-relaxed text-soft [&_a]:text-ink [&_a]:underline [&_h2]:mb-1 [&_h2]:text-sm [&_h2]:font-semibold [&_h2]:text-ink">
          {children}
        </div>
        <nav className="mt-10 flex gap-4 text-xs font-medium">
          <Link to="/privacy">Privacy</Link>
          <Link to="/support">Support</Link>
        </nav>
      </div>
    </div>
  );
}

const Mail = () => <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>;

export function PrivacyScreen() {
  return (
    <Page title="Privacy policy">
      <section>
        <p>
          {APP_NAME} is a training lab notebook. This page says what it keeps,
          who handles it, and how to delete it. Questions: <Mail />.
        </p>
      </section>
      <section>
        <h2>What {APP_NAME} stores</h2>
        <p>
          The training you log (exercises, sets, reps, weights, effort, notes,
          workout photos you attach) and the conditions you choose to record
          (sleep, bodyweight, caffeine, stress and similar, plus any body
          measurements). Your account identifiers (name, email, and your sign-in
          method) are held by our sign-in provider. {APP_NAME} reads no
          contacts, location, or health-app data.
        </p>
      </section>
      <section>
        <h2>How it is used</h2>
        <p>
          Only to run the app for you: showing your history and computing the
          statistics and findings on your own data. We do not sell your data,
          show ads, or track you across other apps or sites. There is no
          third-party analytics or advertising code in the app.
        </p>
      </section>
      <section>
        <h2>Who handles it</h2>
        <p>
          Convex stores your training data. Clerk handles sign-in: the iPhone
          app uses email and password only (with an emailed code to verify
          your email or a new device), and the website may also offer Google or
          Apple. Each acts as a processor for{" "}
          {APP_NAME} and sees data only to provide that service.
        </p>
      </section>
      <section>
        <h2>Your controls</h2>
        <p>
          Export everything any time from Settings, Export. Delete your account
          from Settings, Delete account: your training data, photos and sign-in
          record are erased and cannot be recovered. If you cannot open the app,
          email <Mail /> from the address on the account and we will delete it.
        </p>
      </section>
      <section>
        <h2>Notifications</h2>
        <p>
          The iPhone app can show a local reminder when your rest between sets
          is over. It is off by default, runs on your phone, and sends nothing
          to a server.
        </p>
      </section>
      <section>
        <h2>Children and changes</h2>
        <p>
          {APP_NAME} is not directed at children under 13. If this policy
          changes materially the date above changes and the app shows the
          update.
        </p>
      </section>
    </Page>
  );
}

export function SupportScreen() {
  return (
    <Page title="Support">
      <section>
        <p>
          Stuck or something looks wrong? Email <Mail /> with your phone model
          and iOS version and we will reply. Never send your password.
        </p>
      </section>
      <section>
        <h2>Sign-in trouble</h2>
        <p>
          Use the same method you signed up with. The iPhone app signs in with
          email and password; the website may also offer Google or Apple. A
          6-digit code is emailed to verify your email or a new device, check
          spam if it does not arrive. Forgot your password? Use the "Forgot
          password?" link on the sign-in form.
        </p>
      </section>
      <section>
        <h2>My workouts are missing</h2>
        <p>
          {APP_NAME} needs a connection to save and load. Check you are signed
          in to the same account, then pull the app back to the front.
        </p>
      </section>
      <section>
        <h2>Rest reminders do not show</h2>
        <p>
          In Settings, Workouts, turn on Rest reminder, then allow notifications
          for {APP_NAME} in iPhone Settings, Notifications.
        </p>
      </section>
      <section>
        <h2>Delete my account and data</h2>
        <p>
          Open {APP_NAME}, go to You, Settings, Delete account, type DELETE and
          confirm. Or email <Mail /> from your account address.
        </p>
      </section>
      <section>
        <h2>More</h2>
        <p>
          Read the <Link to="/privacy">privacy policy</Link>.
        </p>
      </section>
    </Page>
  );
}
