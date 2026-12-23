"use no memo";
import { useClerk, useSSO } from "@clerk/expo";
import { useSignInWithApple } from "@clerk/expo/apple";
import { useSignIn, useSignUp } from "@clerk/expo/legacy";
import {
  AppleAuthenticationButton,
  AppleAuthenticationButtonStyle,
  AppleAuthenticationButtonType,
} from "expo-apple-authentication";
import * as AuthSession from "expo-auth-session";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { GoogleLogo } from "phosphor-react-native";
import { useEffect, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  type TextInputInstance,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { radius, useTheme } from "../../theme";
import { Button, Text, TextField } from "../../ui";
import { useVoice } from "../settings/voice";
import { authError, isCancel } from "./errors";
import { LEGAL } from "./legal-links";

WebBrowser.maybeCompleteAuthSession();

type Mode = "signIn" | "signUp" | "forgot";
type Step = "form" | "code" | "reset" | "mfa";

/** Registered redirect on both Clerk instances (dev + prod): com.olivernguyen.frog://oauth-callback. */
const redirectUrl = () =>
  AuthSession.makeRedirectUri({
    scheme: "com.olivernguyen.frog",
    path: "oauth-callback",
  });

function providers(clerk: unknown): { google: boolean; apple: boolean } {
  const s = (
    clerk as {
      __internal_environment?: {
        userSettings?: { social?: Record<string, { enabled?: boolean }> };
      };
    }
  ).__internal_environment?.userSettings?.social;
  return {
    google: !!s?.oauth_google?.enabled,
    apple: !!s?.oauth_apple?.enabled,
  };
}

export function SignInScreen() {
  const { c, mode: scheme } = useTheme();
  const passwordRef = useRef<TextInputInstance>(null);
  const { top, bottom } = useSafeAreaInsets();
  const { t } = useVoice();
  const clerk = useClerk();
  const { signIn, setActive: setActiveIn, isLoaded: inLoaded } = useSignIn();
  const { signUp, setActive: setActiveUp, isLoaded: upLoaded } = useSignUp();
  const { startSSOFlow } = useSSO();
  const { startAppleAuthenticationFlow } = useSignInWithApple();
  const [mode, setMode] = useState<Mode>("signIn");
  const [step, setStep] = useState<Step>("form");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [, tick] = useState(0);
  const loaded = inLoaded && upLoaded;
  const social = providers(clerk);
  useEffect(() => {
    if (loaded) tick((n) => n + 1);
  }, [loaded]);

  const go = (mode2: Mode) => {
    setMode(mode2);
    setStep("form");
    setError(null);
    setInfo(null);
    setCode("");
  };
  async function run(tag: string, fn: () => Promise<void>) {
    if (busy) return;
    setBusy(tag);
    setError(null);
    try {
      await fn();
    } catch (e) {
      if (!isCancel(e)) setError(authError(e));
    } finally {
      setBusy(null);
    }
  }

  const finish = async (
    r:
      | { createdSessionId: string | null; setActive?: typeof setActiveIn }
      | { status: string | null; createdSessionId: string | null },
    set = setActiveIn,
  ) => {
    if (r.createdSessionId && set) await set({ session: r.createdSessionId });
    else setError("Sign-in needs another step. Try email and password.");
  };

  const submitForm = () =>
    run("submit", async () => {
      if (!loaded) return;
      const id = email.trim();
      if (mode === "signIn") {
        const r = await signIn!.create({ identifier: id, password });
        if (r.status === "complete") return finish(r);
        if (
          r.status === "needs_second_factor" ||
          r.status === "needs_client_trust"
        ) {
          const f = r.supportedSecondFactors?.find(
            (x) => x.strategy === "email_code",
          );
          if (!f)
            throw new Error(
              "This account needs a second step Frog can't do yet.",
            );
          await signIn!.prepareSecondFactor({ strategy: "email_code" });
          setStep("mfa");
          setInfo(`We sent a 6-digit code to ${id}.`);
          return;
        }
        throw new Error("Sign-in needs another step. Try again.");
      }
      if (mode === "signUp") {
        await signUp!.create({ emailAddress: id, password });
        await signUp!.prepareEmailAddressVerification({
          strategy: "email_code",
        });
        setStep("code");
        setInfo(`We sent a 6-digit code to ${id}.`);
        return;
      }
      await signIn!.create({
        strategy: "reset_password_email_code",
        identifier: id,
      });
      setStep("reset");
      setPassword("");
      setInfo(`We sent a 6-digit code to ${id}. Enter it with a new password.`);
    });

  const submitCode = () =>
    run("submit", async () => {
      if (step === "code") {
        const r = await signUp!.attemptEmailAddressVerification({
          code: code.trim(),
        });
        if (r.status === "complete") return finish(r, setActiveUp);
        throw new Error("That code didn't finish sign-up. Request a new one.");
      }
      if (step === "mfa") {
        const r = await signIn!.attemptSecondFactor({
          strategy: "email_code",
          code: code.trim(),
        });
        if (r.status === "complete") return finish(r);
        throw new Error("That code didn't work. Try again.");
      }
      const r = await signIn!.attemptFirstFactor({
        strategy: "reset_password_email_code",
        code: code.trim(),
        password,
      });
      if (r.status === "complete") return finish(r);
      throw new Error("Password reset needs another step.");
    });

  const resend = () =>
    run("resend", async () => {
      if (step === "code")
        await signUp!.prepareEmailAddressVerification({
          strategy: "email_code",
        });
      else if (step === "mfa")
        await signIn!.prepareSecondFactor({ strategy: "email_code" });
      else
        await signIn!.create({
          strategy: "reset_password_email_code",
          identifier: email.trim(),
        });
      setInfo("New code sent.");
    });

  const google = () =>
    run("google", async () => {
      const r = await startSSOFlow({
        strategy: "oauth_google",
        redirectUrl: redirectUrl(),
      });
      if (r.createdSessionId && r.setActive)
        await r.setActive({ session: r.createdSessionId });
    });
  const apple = () =>
    run("apple", async () => {
      const r = await startAppleAuthenticationFlow();
      if (r.createdSessionId && r.setActive)
        await r.setActive({ session: r.createdSessionId });
    });

  const title =
    step === "form"
      ? mode === "signIn"
        ? "Sign in to Frog"
        : mode === "signUp"
          ? "Create your account"
          : "Reset password"
      : step === "reset"
        ? "Set a new password"
        : "Check your email";
  const submitLabel =
    step === "form"
      ? mode === "signIn"
        ? "Sign in"
        : mode === "signUp"
          ? "Create account"
          : "Send code"
      : step === "reset"
        ? "Reset password"
        : "Verify";
  const onSubmit = step === "form" ? submitForm : submitCode;
  const showPassword = step === "form" ? mode !== "forgot" : step === "reset";
  const canSubmit =
    step === "form"
      ? email.trim().length > 3 && (mode === "forgot" || password.length > 0)
      : code.trim().length >= 6 && (step !== "reset" || password.length >= 8);

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={{ flex: 1, backgroundColor: c.bg }}
    >
      <ScrollView
        testID="screen-auth"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingTop: top + 32,
          paddingBottom: bottom + 24,
          paddingHorizontal: 24,
          gap: 16,
        }}
      >
        <View style={{ gap: 8 }}>
          <Text variant="title" accessibilityRole="header" testID="auth-title">
            {title}
          </Text>
          <Text tone="secondary">
            {t(
              "A training lab notebook.",
              "A training lab notebook that a frog wandered into and now runs.",
            )}
          </Text>
        </View>

        {step === "form" &&
        mode !== "forgot" &&
        (social.apple || social.google) ? (
          <View style={{ gap: 12 }}>
            {social.apple ? (
              // Apple's own button, so it is not a second green one
              <View
                pointerEvents={busy ? "none" : "auto"}
                style={{ opacity: busy ? 0.45 : 1 }}
              >
                <AppleAuthenticationButton
                  testID="auth-apple"
                  buttonType={AppleAuthenticationButtonType.CONTINUE}
                  buttonStyle={
                    scheme === "night"
                      ? AppleAuthenticationButtonStyle.WHITE
                      : AppleAuthenticationButtonStyle.BLACK
                  }
                  cornerRadius={radius.md}
                  style={{ height: 48 }}
                  onPress={apple}
                />
              </View>
            ) : null}
            {social.google ? (
              <Button
                testID="auth-google"
                kind="ghost"
                full
                label="Continue with Google"
                icon={<GoogleLogo size={22} weight="bold" color={c.text} />}
                loading={busy === "google"}
                disabled={!!busy}
                onPress={google}
                style={{ backgroundColor: c.secondary }}
              />
            ) : null}
            <Text
              variant="label"
              tone="secondary"
              style={{ textAlign: "center" }}
            >
              or use email
            </Text>
          </View>
        ) : null}

        {info ? (
          <Text variant="label" tone="secondary" testID="auth-info">
            {info}
          </Text>
        ) : null}

        {step === "form" ? (
          <TextField
            testID="auth-email"
            label="Email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => passwordRef.current?.focus()}
          />
        ) : (
          <TextField
            testID="auth-code"
            label="6-digit code"
            value={code}
            onChangeText={setCode}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            maxLength={8}
            autoFocus
          />
        )}
        {showPassword ? (
          <TextField
            testID="auth-password"
            ref={passwordRef}
            label={
              step === "reset" || mode === "signUp"
                ? "New password (8 or more)"
                : "Password"
            }
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete={
              mode === "signIn" ? "current-password" : "new-password"
            }
            textContentType={mode === "signIn" ? "password" : "newPassword"}
            returnKeyType="go"
            onSubmitEditing={canSubmit ? onSubmit : undefined}
          />
        ) : null}

        {error ? (
          <Text tone="danger" accessibilityRole="alert" testID="auth-error">
            {error}
          </Text>
        ) : null}

        <Button
          testID="auth-submit"
          kind="fern"
          full
          label={submitLabel}
          loading={busy === "submit"}
          disabled={!canSubmit || !loaded || (!!busy && busy !== "submit")}
          onPress={onSubmit}
        />

        <View style={{ gap: 4 }}>
          {step === "form" && mode === "signIn" ? (
            <Button
              testID="auth-forgot"
              kind="ghost"
              label="Forgot password?"
              onPress={() => go("forgot")}
            />
          ) : null}
          {step === "form" ? (
            <Button
              testID="auth-switch"
              kind="ghost"
              label={
                mode === "signUp"
                  ? "I already have an account"
                  : mode === "forgot"
                    ? "Back to sign in"
                    : "Create an account"
              }
              onPress={() => go(mode === "signIn" ? "signUp" : "signIn")}
            />
          ) : (
            <>
              <Button
                testID="auth-resend"
                kind="ghost"
                label="Send a new code"
                disabled={!!busy}
                onPress={resend}
              />
              <Button
                testID="auth-back"
                kind="ghost"
                label="Back"
                onPress={() => go(mode)}
              />
            </>
          )}
        </View>

        <Text variant="label" tone="secondary" style={{ textAlign: "center" }}>
          By continuing you agree to the{" "}
          <Text
            testID="auth-privacy"
            variant="label"
            tone="accent"
            weight="semibold"
            accessibilityRole="link"
            onPress={() => void Linking.openURL(LEGAL.privacy)}
          >
            Privacy policy
          </Text>
          .
        </Text>
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            justifyContent: "center",
            gap: 8,
          }}
        >
          <Button
            testID="auth-support"
            kind="ghost"
            label="Support"
            onPress={() => Linking.openURL(LEGAL.support)}
          />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
