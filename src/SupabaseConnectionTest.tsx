import { useState } from "react";

import { testSupabaseConnection, type SupabaseConnectionTestResult } from "./lib/supabase";
import "./App.css";

export default function SupabaseConnectionTest() {
  const [result, setResult] = useState<SupabaseConnectionTestResult | null>(null);
  const [testing, setTesting] = useState(false);

  async function runTest() {
    setTesting(true);
    setResult(null);
    setResult(await testSupabaseConnection());
    setTesting(false);
  }

  return (
    <main className="app-shell connection-test-shell">
      <section className="panel connection-test-panel">
        <h1>Supabase connection test</h1>
        <p>
          This test checks the Supabase Auth health endpoint using the configured project URL
          and publishable key. It does not query or change task data, and it does not test
          database access policies.
        </p>
        <button className="action-button primary connection-test-button" type="button" onClick={runTest} disabled={testing}>
          {testing ? "Checking connection…" : "Run connection test"}
        </button>
        {result && (
          <p className={`connection-test-result ${result.success ? "success" : result.reachable ? "response" : "failure"}`} role="status">
            {result.message}
          </p>
        )}
        <p className="muted connection-test-note">
          Task RLS has not been checked. If a future task query is denied, that indicates an access-policy issue and does not by itself show that this project connection failed.
        </p>
        <a className="connection-test-home" href="/">Return to Operations App</a>
      </section>
    </main>
  );
}
