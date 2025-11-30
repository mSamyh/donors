// Application configuration (centralized for security)
window.APP_CONFIG = {
  // API/Backend configuration
  SUPABASE: {
    PROJECT_URL: window.location.hostname.includes('localhost')
      ? 'http://localhost:54321'
      : 'https://lwtiuunsotshfcwnijeu.supabase.co',
    ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imx3dGl1dW5zb3RzaGZjd25pamV1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjM1NDIxMTMsImV4cCI6MjA3OTExODExM30.LOUTCS7CifLmzcPjihRE5LnSkAcivfVhHDpOwvdYAXQ',
    FUNCTIONS: {
      SEND_SMS: 'send-blood-request-sms-textbee'
    }
  },
  // Page/Route configuration
  PAGES: {
    HOME: 'index.html',
    LOGIN: 'login-user.html',
    LOGIN_ADMIN: 'login-admin.html',
    REGISTER: 'register.html',
    PROFILE: 'profile.html',
    BLOOD_REQUEST_FORM: 'blood-request.html',
    BLOOD_REQUESTS_LIST: 'blood-requests.html',
    DONOR_PROFILE: 'donor-profile.html',
    ADMIN: 'admin.html',
    PASSWORD_RESET: 'password-reset.html',
    PASSWORD_RESET_CONFIRM: 'reset-password-confirm.html'
  }
};

// Backward compatibility alias
window.SUPABASE_CONFIG = window.APP_CONFIG.SUPABASE;

// Initialize Supabase client
(function initSupabaseClient() {
  try {
    const config = window.APP_CONFIG.SUPABASE;

    // Wait for supabase library to load from CDN
    let retries = 0;
    const checkSupabase = setInterval(() => {
      if (window.supabase && window.supabase.createClient) {
        clearInterval(checkSupabase);

        // Create and expose the Supabase client
        window.supabaseClient = window.supabase.createClient(
          config.PROJECT_URL,
          config.ANON_KEY
        );

        console.log('✅ Supabase client initialized successfully');
      } else if (retries++ > 50) {
        clearInterval(checkSupabase);
        console.error('❌ Failed to initialize Supabase client - library did not load');
      }
    }, 100);
  } catch (err) {
    console.error('❌ Error initializing Supabase:', err);
  }
})();

console.log('✅ Supabase initialization script loaded');
