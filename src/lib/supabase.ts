import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

if (!supabaseUrl || !supabasePublishableKey) {
  throw new Error(
    "Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in a local environment file.",
  );
}

export const supabase = createClient(supabaseUrl, supabasePublishableKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

export type SupabaseConnectionTestResult = {
  reachable: boolean;
  success: boolean;
  message: string;
};

export async function testSupabaseConnection(): Promise<SupabaseConnectionTestResult> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 8000);

  try {
    const healthUrl = new URL("/auth/v1/health", supabaseUrl);
    const response = await fetch(healthUrl, {
      method: "GET",
      headers: { apikey: supabasePublishableKey },
      signal: controller.signal,
    });

    if (response.ok) {
      return {
        reachable: true,
        success: true,
        message: `Supabase Auth health endpoint responded successfully (HTTP ${response.status}). No database or task records were queried.`,
      };
    }

    if (response.status === 401 || response.status === 403) {
      return {
        reachable: true,
        success: false,
        message: `The Supabase endpoint responded (HTTP ${response.status}) but rejected the configured publishable key. Verify the project URL and key. No database or task records were queried.`,
      };
    }

    return {
      reachable: true,
      success: false,
      message: `The Supabase endpoint responded (HTTP ${response.status}), but its health check did not succeed. No database or task records were queried.`,
    };
  } catch {
    return {
      reachable: false,
      success: false,
      message: controller.signal.aborted
        ? "The Supabase health check timed out. Check the network and project URL."
        : "No response was received from the Supabase health endpoint. Check the network, browser access, and project URL.",
    };
  } finally {
    window.clearTimeout(timeout);
  }
}
