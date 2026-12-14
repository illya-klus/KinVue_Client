"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useEffect, useRef, useState } from "react";
import { Lockup } from "@/components/brand/logo";
import { Field } from "@/components/ui/field";
import { Hall } from "@/components/ui/hall";
import { Notice } from "@/components/ui/states";
import { useAuth } from "@/lib/auth/auth-context";
import { describeError, GatewayError } from "@/lib/gateway/errors";
import { safeReturnTo } from "@/lib/format";

export default function LoginPage() {
  return (
    <Suspense>
      <Login />
    </Suspense>
  );
}

function Login() {
  const { login, accessToken, isReady } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const returnTo = params.get("returnTo");
  const target = safeReturnTo(returnTo, "/");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [credentialsMismatch, setCredentialsMismatch] = useState(false);
  const [busy, setBusy] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (accessToken) router.replace(target);
  }, [accessToken, router, target]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setFieldError(null);
    if (!email.trim() || !password) {
      setFieldError("Enter your email and password.");
      emailRef.current?.focus();
      return;
    }
    setBusy(true);
    try {
      await login(email.trim(), password);
    } catch (err) {
      const mismatch = err instanceof GatewayError && err.status === 401;
      setCredentialsMismatch(mismatch);
      setError(
        mismatch
          ? "Email or password doesn't match"
          : describeError(err, "Couldn't sign in. Try again."),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Hall kind="full" />
      <div className="auth">
        <div className="form">
          <Lockup />
          <h1 className="h1">Sign in</h1>
          {returnTo ? <p className="meta">Then you&apos;ll go straight back.</p> : null}
          <form onSubmit={onSubmit} noValidate>
            <Field label="Email" error={fieldError}>
              {(props) => (
                <input
                  {...props}
                  ref={emailRef}
                  className="input"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              )}
            </Field>
            <Field label="Password">
              {(props) => (
                <input
                  {...props}
                  className="input"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              )}
            </Field>
            {error ? (
              <Notice tone="err" title={error}>
                {/* Only a mismatch is fixed by the fields; 429/5xx/offline are not. */}
                {credentialsMismatch ? "Check both and try again." : null}
              </Notice>
            ) : null}
            <button className={`btn btn-primary btn-lg${busy ? " is-busy" : ""}`} type="submit" disabled={!isReady}>
              {busy ? "Signing in…" : "Sign in"}
            </button>
          </form>
          <p className="alt">
            New here?{" "}
            <Link href={returnTo ? `/register?returnTo=${encodeURIComponent(returnTo)}` : "/register"}>
              Create account
            </Link>
          </p>
        </div>
      </div>
    </>
  );
}
