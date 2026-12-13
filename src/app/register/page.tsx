"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useEffect, useState } from "react";
import { Lockup } from "@/components/brand/logo";
import { Field } from "@/components/ui/field";
import { Hall } from "@/components/ui/hall";
import { Notice } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/lib/auth/auth-context";
import { describeError, GatewayError } from "@/lib/gateway/errors";
import { safeReturnTo } from "@/lib/format";

type Key = "email" | "username" | "displayName" | "password" | "confirm";

const USERNAME = /^[a-z0-9_]{3,30}$/;

const TAKEN = {
  email: "That email is already registered.",
  username: "That username is already taken.",
} as const;

/** Auth sends 409 with a stable reason (EMAIL_TAKEN / USERNAME_TAKEN). */
function takenField(err: unknown): keyof typeof TAKEN | null {
  if (!(err instanceof GatewayError) || err.status !== 409) return null;
  if (err.body?.reason === "EMAIL_TAKEN") return "email";
  if (err.body?.reason === "USERNAME_TAKEN") return "username";
  return null;
}

export default function RegisterPage() {
  return (
    <Suspense>
      <Register />
    </Suspense>
  );
}

function Register() {
  const { register, login, accessToken } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const returnTo = useSearchParams().get("returnTo");
  const target = safeReturnTo(returnTo, "/");
  const [form, setForm] = useState<Record<Key, string>>({
    email: "",
    username: "",
    displayName: "",
    password: "",
    confirm: "",
  });
  const [errors, setErrors] = useState<Partial<Record<Key, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Signed in (after the automatic sign-in below, or opened later via Back):
  // this page has nothing to offer, go to Home or the returnTo target.
  useEffect(() => {
    if (accessToken) router.replace(target);
  }, [accessToken, router, target]);

  const set = (key: Key) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  function validate() {
    const next: Partial<Record<Key, string>> = {};
    const username = form.username.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) next.email = "Enter an email like name@example.com.";
    if (!USERNAME.test(username)) next.username = "Use 3–30 characters: a–z, 0–9 or _.";
    if (!form.displayName.trim()) next.displayName = "Add a name.";
    else if (form.displayName.trim().length > 100) next.displayName = "Use up to 100 characters.";
    if (form.password.length < 12) next.password = "Use at least 12 characters.";
    else if (form.password !== form.confirm) next.confirm = "Passwords don't match.";
    return next;
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const found = validate();
    setErrors(found);
    const firstInvalid = (Object.keys(found) as Key[])[0];
    if (firstInvalid) {
      event.currentTarget.querySelector<HTMLInputElement>(`[name="${firstInvalid}"]`)?.focus();
      return;
    }
    const formEl = event.currentTarget;
    const email = form.email.trim();
    setBusy(true);
    try {
      await register({
        email,
        username: form.username.trim().toLowerCase(),
        displayName: form.displayName.trim(),
        password: form.password,
      });
    } catch (err) {
      const taken = takenField(err);
      if (taken) {
        setErrors({ [taken]: TAKEN[taken] });
        formEl.querySelector<HTMLInputElement>(`[name="${taken}"]`)?.focus();
      } else if (err instanceof GatewayError && err.status === 409) {
        setError("That email or username is already taken.");
      } else {
        setError(describeError(err, "Couldn't create the account. Try again."));
      }
      setBusy(false);
      return;
    }
    // D3: sign in with the same credentials through the normal login, so the
    // session uses the one cookie contract. Success redirects via the effect.
    try {
      await login(email, form.password);
    } catch {
      toast("Account created. Sign in to continue.");
      router.push(returnTo ? `/login?returnTo=${encodeURIComponent(target)}` : "/login");
      setBusy(false);
    }
  }

  return (
    <>
      <Hall kind="full" />
      <div className="auth">
        <div className="form">
          <Lockup />
          <h1 className="h1">Create account</h1>
          <form onSubmit={onSubmit} noValidate>
            <Field label="Email" error={errors.email}>
              {(p) => <input {...p} name="email" className="input" type="email" autoComplete="email" value={form.email} onChange={set("email")} />}
            </Field>
            <Field label="Username" hint="a–z, 0–9, _ · can't be changed" error={errors.username}>
              {(p) => <input {...p} name="username" className="input" autoComplete="username" value={form.username} onChange={set("username")} />}
            </Field>
            <Field label="Name" error={errors.displayName}>
              {(p) => <input {...p} name="displayName" className="input" autoComplete="nickname" maxLength={100} value={form.displayName} onChange={set("displayName")} />}
            </Field>
            <Field label="Password" hint="12+ characters" error={errors.password}>
              {(p) => <input {...p} name="password" className="input" type="password" autoComplete="new-password" value={form.password} onChange={set("password")} />}
            </Field>
            <Field label="Repeat password" error={errors.confirm}>
              {(p) => <input {...p} name="confirm" className="input" type="password" autoComplete="new-password" value={form.confirm} onChange={set("confirm")} />}
            </Field>
            {error ? <Notice tone="err" title={error} /> : null}
            <button className={`btn btn-primary btn-lg${busy ? " is-busy" : ""}`} type="submit">
              {busy ? "Creating account…" : "Create account"}
            </button>
          </form>
          <p className="alt">
            Have an account? <Link href="/login">Sign in</Link>
          </p>
        </div>
      </div>
    </>
  );
}
