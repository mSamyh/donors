let supabaseClient = null;
let atollsLoaded = false; // Flag to prevent duplicate initialization

const URGENCY_LABELS = {
  low: 'Low Priority',
  medium: 'Medium Priority',
  high: 'High Priority',
  critical: 'Critical - Emergency'
};

// Get current user from Supabase auth
async function getCurrentUser() {
  try {
    // Use getSupabaseClient to get a fresh client
    const client = await getSupabaseClient();
    const { data: { session }, error } = await client.auth.getSession();

    if (error) {
      console.error('Error getting session:', error);
      return null;
    }

    return session?.user || null;
  } catch (err) {
    console.error('Error getting user:', err);
    return null;
  }
}

// Load atolls into the atoll dropdown
async function loadAtolls() {
  try {
    // Prevent loading atolls multiple times
    if (atollsLoaded) {
      console.log('ℹ️ Atolls already loaded, skipping duplicate load');
      return;
    }

    const { data, error } = await supabaseClient
      .from('maldivian_locations')
      .select('atoll_code, atoll_name')
      .order('atoll_code')
      .throwOnError();

    if (error) {
      console.error('Error loading atolls:', error);
      return;
    }

    const atollSelect = document.getElementById('atollSelect');

    // Clear existing options (keep the placeholder)
    while (atollSelect.options.length > 1) {
      atollSelect.remove(1);
    }

    const uniqueAtolls = [];
    const seenAtolls = new Set();

    // Get unique atolls
    data.forEach(row => {
      if (!seenAtolls.has(row.atoll_code)) {
        seenAtolls.add(row.atoll_code);
        uniqueAtolls.push({ code: row.atoll_code, name: row.atoll_name });
      }
    });

    // Add atoll options
    uniqueAtolls.forEach(atoll => {
      const option = document.createElement('option');
      option.value = atoll.code;
      option.textContent = atoll.name;
      atollSelect.appendChild(option);
    });

    // Add event listener to load islands when atoll is selected
    atollSelect.addEventListener('change', loadIslandsByAtoll);

    // Mark atolls as loaded
    atollsLoaded = true;
    console.log('✅ Atolls loaded successfully:', uniqueAtolls.length, 'unique atolls');
  } catch (err) {
    console.error('Error in loadAtolls:', err);
  }
}

// Load islands for selected atoll
async function loadIslandsByAtoll() {
  const atollSelect = document.getElementById('atollSelect');
  const islandSelect = document.getElementById('islandSelect');
  const selectedAtoll = atollSelect.value;

  // Reset island select
  islandSelect.innerHTML = '<option value="">-- Select Island --</option>';
  document.getElementById('location').value = '';

  if (!selectedAtoll) {
    return;
  }

  try {
    const { data, error } = await supabaseClient
      .from('maldivian_locations')
      .select('island_name')
      .eq('atoll_code', selectedAtoll)
      .order('island_name')
      .throwOnError();

    if (error) {
      console.error('Error loading islands:', error);
      return;
    }

    // Add island options
    data.forEach(row => {
      const option = document.createElement('option');
      option.value = row.island_name;
      option.textContent = row.island_name;
      islandSelect.appendChild(option);
    });
  } catch (err) {
    console.error('Error in loadIslandsByAtoll:', err);
  }
}

// Check authentication on page load
document.addEventListener('DOMContentLoaded', async () => {
  try {
    // Get fresh Supabase client
    console.log('Initializing blood request page...');

    try {
      supabaseClient = await getSupabaseClient();
    } catch (clientErr) {
      console.error('❌ Failed to get Supabase client:', clientErr);
      // Try using window.supabaseClient as fallback
      if (window.supabaseClient) {
        supabaseClient = window.supabaseClient;
        console.log('Using fallback window.supabaseClient');
      } else {
        throw clientErr;
      }
    }

    if (!supabaseClient) {
      console.error('❌ Supabase client failed to initialize');
      const loginPage = 'login-user.html';
      window.location.href = loginPage;
      return;
    }

    console.log('✅ Supabase client initialized');

    // Check if user is logged in
    const user = await getCurrentUser();
    if (!user) {
      console.log('❌ User not logged in, redirecting to login...');
      const loginPage = 'login-user.html';
      window.location.href = loginPage;
      return;
    }

    console.log('✅ User authenticated:', user.id);
  } catch (err) {
    console.error('❌ Error during initialization:', err);
    console.error('❌ Full error:', err.message, err.stack);
    // Don't redirect immediately - try to see what's available
    console.error('Attempting to diagnose issue...');
    console.error('window.supabaseClient:', typeof window.supabaseClient);
    console.error('window.supabase:', typeof window.supabase);

    // Only redirect after a delay to ensure we've tried everything
    setTimeout(() => {
      window.location.href = 'login-user.html';
    }, 2000);
    return;
  }

  // User is logged in, proceed with form setup
  const islandSelect = document.getElementById('islandSelect');
  if (islandSelect) {
    islandSelect.addEventListener('change', () => {
      const selectedIsland = islandSelect.value;
      document.getElementById('location').value = selectedIsland;
    });
  }

  // Load atolls
  await loadAtolls();
});

// Check if user already has an open request for this blood type today
async function checkDailyRequestLimit(userId, bloodType) {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const { data, error } = await supabaseClient
      .from('blood_requests')
      .select('id')
      .eq('requester_user_id', userId)
      .eq('blood_type', bloodType)
      .eq('status', 'open')
      .gte('created_at', today.toISOString())
      .maybeSingle();

    if (error) {
      console.error('Error checking request limit:', error);
      return false;
    }

    // data will be null if no request found, object if one found, error if multiple
    return data !== null;
  } catch (err) {
    console.error('Error in checkDailyRequestLimit:', err);
    return false;
  }
}

// Handle form submission
document.getElementById('bloodRequestForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  console.log('=== FORM SUBMISSION STARTED ===');

  const submitBtn = document.getElementById('submitBtn');
  const submitBtnText = document.getElementById('submitBtnText');
  const submitBtnLoading = document.getElementById('submitBtnLoading');

  submitBtn.disabled = true;
  submitBtnText.style.display = 'none';
  submitBtnLoading.style.display = 'inline-block';

  try {
    const bloodType = document.getElementById('bloodType').value;
    const unitsNeeded = parseInt(document.getElementById('unitsNeeded').value);
    const urgencySelect = document.getElementById('urgencyLevel');
    const urgency = urgencySelect.value;

    if (!bloodType) {
      showMessage('Please select a blood type', 'error');
      resetSubmitButton();
      return;
    }

    if (!urgency) {
      showMessage('Please select an urgency level', 'error');
      resetSubmitButton();
      return;
    }

    console.log('Selected urgency:', urgency);
    const requesterName = document.getElementById('requesterName').value.trim();
    const requesterContact = document.getElementById('requesterContact').value.trim();
    const requesterEmail = document.getElementById('requesterEmail').value.trim() || null;
    const hospitalName = document.getElementById('hospitalName').value.trim();
    const location = document.getElementById('location').value.trim();
    const reason = document.getElementById('reason').value.trim();
    const notes = document.getElementById('notes').value.trim() || null;

    // Validate phone number (basic validation)
    if (!/^\d{7,}$/.test(requesterContact.replace(/\D/g, ''))) {
      showMessage('Please enter a valid phone number', 'error');
      submitBtn.disabled = false;
      submitBtnText.style.display = 'inline';
      submitBtnLoading.style.display = 'none';
      return;
    }

    console.log('Validation passed. Checking daily request limit...');

    // Get current user
    const currentUser = await getCurrentUser();
    if (!currentUser) {
      showMessage('Please log in to post a blood request', 'error');
      resetSubmitButton();
      return;
    }

    const requesterUserId = currentUser.id;

    // Check if user already has an open request for this blood type today
    const hasExistingRequest = await checkDailyRequestLimit(requesterUserId, bloodType);
    if (hasExistingRequest) {
      showMessage(`You already have an open blood request for ${bloodType} today. Only one request per blood type per day is allowed.`, 'error');
      resetSubmitButton();
      return;
    }

    console.log('Daily limit check passed. Creating blood request...');

    // Create blood request with requester user ID
    const { data: requestData, error: requestError } = await supabaseClient
      .from('blood_requests')
      .insert([{
        blood_type: bloodType,
        units_needed: unitsNeeded,
        urgency_level: urgency,
        urgency_label: URGENCY_LABELS[urgency],
        requester_name: requesterName,
        requester_contact: requesterContact,
        requester_email: requesterEmail,
        hospital_name: hospitalName,
        location: location,
        reason: reason,
        notes: notes,
        requester_user_id: requesterUserId,
        created_by: requesterUserId
      }])
      .select();

    if (requestError) {
      console.error('Database insert error:', requestError);
      showMessage('Error creating request: ' + requestError.message, 'error');
      resetSubmitButton();
      return;
    }

    if (!requestData || requestData.length === 0) {
      console.error('No data returned from insert');
      showMessage('Error: Request was created but no data returned', 'error');
      resetSubmitButton();
      return;
    }

    const request = requestData[0];
    console.log('=== BLOOD REQUEST CREATED SUCCESSFULLY ===');
    console.log('Request ID:', request.id);
    console.log('Blood Type:', request.blood_type);

    // Send SMS notifications - WAIT for completion before redirecting
    console.log('=== CALLING SMS NOTIFICATION FUNCTION ===');
    console.log('Request object for SMS:', {
      id: request.id,
      blood_type: request.blood_type,
      urgency_level: request.urgency_level,
      requester_name: request.requester_name
    });

    try {
      const smsResult = await sendSmsNotifications(request);
      console.log('>>> SMS NOTIFICATION COMPLETED:', smsResult);
    } catch (smsErr) {
      console.error('>>> SMS NOTIFICATION FAILED:', smsErr);
      console.error('>>> SMS ERROR DETAILS:', {
        message: smsErr.message,
        stack: smsErr.stack,
        type: smsErr.constructor.name
      });
    }

    // Send Telegram notification to admin about new blood request
    console.log('=== CALLING TELEGRAM NOTIFICATION FUNCTION ===');
    try {
      if (typeof sendNewBloodRequestNotification === 'function') {
        const telegramResult = await sendNewBloodRequestNotification(
          request.blood_type,
          request.urgency_level,
          request.requester_name,
          request.units_needed
        );
        console.log('>>> TELEGRAM NOTIFICATION COMPLETED:', telegramResult);
      } else {
        console.warn('sendNewBloodRequestNotification function not available');
      }
    } catch (telegramErr) {
      console.error('>>> TELEGRAM NOTIFICATION FAILED:', telegramErr);
    }

    // Create notification metadata for poster
    console.log('Creating request notification metadata...');
    try {
      await createRequestNotificationMetadata(request.id, requesterUserId);
    } catch (err) {
      console.error('Failed to create notification metadata:', err);
    }

    // Clear form
    document.getElementById('bloodRequestForm').reset();
    document.querySelectorAll('input[name="urgency"]').forEach(radio => {
      radio.checked = false;
    });

    showMessage(
      'Blood request posted successfully! Available donors are being notified via SMS.',
      'success'
    );

    resetSubmitButton();

    // Redirect to requests page after 2 seconds
    setTimeout(() => {
      const config = window.APP_CONFIG || {};
      const listPage = config.PAGES?.BLOOD_REQUESTS_LIST || 'blood-requests.html';
      window.location.href = listPage;
    }, 2000);
  } catch (err) {
    console.error('=== FORM SUBMISSION ERROR ===:', err);
    showMessage('Error: ' + err.message, 'error');
    resetSubmitButton();
  }
});

// Helper function to reset submit button
function resetSubmitButton() {
  const submitBtn = document.getElementById('submitBtn');
  const submitBtnText = document.getElementById('submitBtnText');
  const submitBtnLoading = document.getElementById('submitBtnLoading');

  submitBtn.disabled = false;
  submitBtnText.style.display = 'inline';
  submitBtnLoading.style.display = 'none';
}

// Send SMS notifications to available donors only
async function sendSmsNotifications(request) {
  console.log('>>> SMS NOTIFICATION FUNCTION CALLED <<<');
  console.log('Request:', request);

  try {
    // Use APP_CONFIG for full configuration with functions
    const config = window.APP_CONFIG?.SUPABASE || {};
    const projectUrl = config.PROJECT_URL;
    const anonKey = config.ANON_KEY;
    const sendSmsFunction = config.FUNCTIONS?.SEND_SMS;

    if (!projectUrl || !anonKey || !sendSmsFunction) {
      throw new Error('Supabase configuration not available');
    }

    const url = `${projectUrl}/functions/v1/${sendSmsFunction}`;
    console.log('>>> SMS request initiated');

    const body = JSON.stringify({ request: request });

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${anonKey}`
      },
      body: body
    });

    console.log('>>> SMS RESPONSE STATUS:', response.status);

    const result = await response.json();
    console.log('>>> SMS RESPONSE DATA:', result);

    return result;
  } catch (err) {
    console.error('>>> SMS FUNCTION ERROR:', err);
    throw err;
  }
}

// Create notification metadata for request poster to track responses
async function createRequestNotificationMetadata(requestId, requesterUserId) {
  try {
    if (!requesterUserId) return;

    const { error } = await supabaseClient
      .from('request_notifications')
      .insert([{
        request_id: requestId,
        donor_id: null,
        notification_type: 'in_app',
        message: 'Your blood request has been posted',
        sent_at: new Date().toISOString()
      }]);

    if (error) {
      console.error('Error creating notification metadata:', error);
    }
  } catch (err) {
    console.error('Error in createRequestNotificationMetadata:', err);
  }
}

function showMessage(message, type = 'info') {
  const messageEl = document.getElementById('messageContainer');
  messageEl.textContent = message;
  messageEl.className = 'message ' + type;
  messageEl.classList.remove('hide');

  if (type === 'success' || type === 'info') {
    setTimeout(() => {
      messageEl.classList.add('hide');
    }, 5000);
  }
}

// Wait for Supabase client to initialize
(async function waitForSupabaseInit() {
  let retries = 0;
  while (!window.supabaseClient && retries < 50) {
    await new Promise(r => setTimeout(r, 100));
    retries++;
  }
  if (window.supabaseClient) {
    supabaseClient = window.supabaseClient;
    console.log('Blood Request: Supabase client ready');
  }
})();
