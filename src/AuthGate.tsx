import { useEffect, useState } from "react";
import type { FormEvent } from "react";

import App from "./App";
import { supabase } from "./lib/supabase";
import "./Auth.css";

type AuthStatus = "loading" | "signed-in" | "signed-out";

function friendlySignInError(error: { message: string; status?: number }) {
  const message = error.message.toLowerCase();

  if (error.status === 429 || message.includes("rate limit")) {
    return "Too many sign-in attempts. Please wait a moment and try again.";
  }
  if (message.includes("email not confirmed")) {
    return "Please confirm your email before signing in.";
  }
  if (message.includes("fetch") || message.includes("network")) {
    return "We couldn't reach the sign-in service. Check your connection and try again.";
  }
  if (error.status === 400 || message.includes("invalid login credentials")) {
    return "Email or password is incorrect. Check your details and try again.";
  }
  return "We couldn't sign you in right now. Please try again.";
}

export default function AuthGate() {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [signingIn, setSigningIn] = useState(false);
  const [signInError, setSignInError] = useState("");
  const [signOutError, setSignOutError] = useState("");

  useEffect(() => {
    let mounted = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (mounted) setStatus(session ? "signed-in" : "signed-out");
    });

    void supabase.auth.getSession().then(({ data, error }) => {
      if (!mounted) return;
      setStatus(error ? "signed-out" : data.session ? "signed-in" : "signed-out");
      if (error) setSignInError("We couldn't restore your sign-in. Please sign in again.");
    }).catch(() => {
      if (!mounted) return;
      setStatus("signed-out");
      setSignInError("We couldn't restore your sign-in. Please sign in again.");
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  async function handleSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (signingIn) return;

    setSigningIn(true);
    setSignInError("");
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        setSignInError(friendlySignInError(error));
        return;
      }
      setPassword("");
      setStatus("signed-in");
    } catch {
      setSignInError("We couldn't reach the sign-in service. Check your connection and try again.");
    } finally {
      setSigningIn(false);
    }
  }

  async function handleSignOut() {
    setSignOutError("");
    const { error } = await supabase.auth.signOut();
    if (error) setSignOutError("We couldn't sign you out. Please try again.");
  }

  if (status === "loading") {
    return <main className="auth-loading">Checking your sign-in…</main>;
  }

  if (status === "signed-in") {
    return <App onSignOut={handleSignOut} signOutError={signOutError} />;
  }

  return (
    <main className="auth-screen">
      <section className="auth-card" aria-labelledby="sign-in-title">
        <div className="auth-brand">❄ Rink Operations</div>
        <h1 id="sign-in-title">Sign in</h1>
        <p className="auth-description">Use your Operations App account to continue.</p>
        <form className="auth-form" onSubmit={handleSignIn}>
          <label htmlFor="auth-email">Email</label>
          <input
            id="auth-email"
            className="form-control"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
          <label htmlFor="auth-password">Password</label>
          <input
            id="auth-password"
            className="form-control"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
          {signInError && <p className="auth-error" role="alert">{signInError}</p>}
          <button className="action-button primary auth-submit" type="submit" disabled={signingIn || !email.trim() || !password}>
            {signingIn ? "Signing in…" : "Sign In"}
          </button>
        </form>
      </section>
    </main>
  );
}
