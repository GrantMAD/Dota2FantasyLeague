/**
 * Supabase Server-side Client
 * 
 * Used for background jobs and server-side operations
 * Initializes Supabase client with environment variables
 */

import { createClient } from '@supabase/supabase-js';

function createSupabaseServerClient(url: string, key: string) {
  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

let supabaseClient: ReturnType<typeof createSupabaseServerClient> | null = null;

/**
 * Get or create Supabase server client
 * Reuses singleton instance for efficiency
 */
export function getSupabaseServerClient(): ReturnType<typeof createSupabaseServerClient> {
  if (supabaseClient) {
    return supabaseClient;
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  // This helper is for privileged server operations and must never silently use the public key.
  const serverKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url) {
    throw new Error(
      'Missing Supabase environment variable: NEXT_PUBLIC_SUPABASE_URL'
    );
  }

  if (!serverKey) {
    throw new Error(
      'Missing Supabase environment variable: SUPABASE_SERVICE_ROLE_KEY. The privileged server client requires this key.'
    );
  }

  supabaseClient = createSupabaseServerClient(url, serverKey);
  return supabaseClient;
}

/**
 * Create an isolated client for token verification and refresh operations.
 * Auth refresh writes a session onto its client, so it must not share the
 * privileged database client's auth state across server requests.
 */
export function createSupabaseAuthClient(): ReturnType<typeof createSupabaseServerClient> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serverKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url) {
    throw new Error('Missing Supabase environment variable: NEXT_PUBLIC_SUPABASE_URL');
  }
  if (!serverKey) {
    throw new Error(
      'Missing Supabase environment variable: SUPABASE_SERVICE_ROLE_KEY. The auth client requires this key.'
    );
  }

  return createSupabaseServerClient(url, serverKey);
}

/**
 * Execute a database query with error handling
 */
export async function executeQuery<T>(
  query: Promise<{ data: T | null; error: Error | null }>
): Promise<T> {
  const { data, error } = await query;
  
  if (error) {
    throw new Error(`Database query failed: ${error.message}`);
  }
  
  return data as T;
}
