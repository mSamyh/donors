/**
 * Supabase Client Helper
 * Provides a safe way to access the initialized Supabase client
 * across all pages without race conditions
 */

// Helper function to ensure supabaseClient is initialized
async function getSupabaseClient() {
  try {
    // If already initialized, return it
    if (window.supabaseClient) {
      return window.supabaseClient;
    }

    // Otherwise, wait for it to initialize
    let retries = 0;
    const maxRetries = 100; // 5 seconds (100 * 50ms)

    while (!window.supabaseClient && retries < maxRetries) {
      await new Promise(r => setTimeout(r, 50));
      retries++;
    }

    // Final check
    if (!window.supabaseClient) {
      console.error('❌ Supabase client failed to initialize after 5 seconds');
      console.error('  - window.supabase:', typeof window.supabase);
      console.error('  - window.supabase.createClient:', typeof window.supabase?.createClient);
      throw new Error('Supabase client failed to initialize after 5 seconds - library not loaded');
    }

    return window.supabaseClient;
  } catch (error) {
    console.error('❌ getSupabaseClient error:', error);
    throw error;
  }
}

// Convenience function that can be used in try-catch blocks
async function ensureSupabase() {
  return await getSupabaseClient();
}

console.log('✅ Supabase Client Helper loaded');
