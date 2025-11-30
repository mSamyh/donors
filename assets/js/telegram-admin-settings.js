// Telegram Admin Settings Handler - Simplified
// Manages the UI and interactions for Telegram notification configuration

let currentAdminId = null;

// Initialize Telegram Settings
async function initTelegramSettings() {
  try {
    const supabaseClient = await getSupabaseClient();
    const { data: { user }, error } = await supabaseClient.auth.getUser();

    if (error || !user) {
      console.error('Error getting current user');
      return;
    }

    // Get the admin record from admins table
    const { data: adminRecord, error: adminError } = await supabaseClient
      .from('admins')
      .select('id, user_id')
      .eq('user_id', user.id)
      .single();

    if (adminError || !adminRecord) {
      console.error('Error getting admin record:', adminError);
      return;
    }

    currentAdminId = adminRecord.id; // Use admin table id, not user id
    console.log('✅ Current admin ID:', currentAdminId);

    // Setup event listeners
    setupTelegramEventListeners();
  } catch (err) {
    console.error('Telegram settings init error:', err);
  }
}

// Setup event listeners
function setupTelegramEventListeners() {
  console.log('🔧 Setting up Telegram event listeners...');

  // Test & Save button
  const testSaveBtn = document.getElementById('testSaveBtn');
  if (testSaveBtn) {
    testSaveBtn.addEventListener('click', handleTestAndSave);
    console.log('✅ Test & Save button listener attached');
  }

  // Modal close button
  const closeModalBtn = document.getElementById('closeTelegramModal');
  if (closeModalBtn) {
    closeModalBtn.addEventListener('click', closeTelegramSettings);
    console.log('✅ Close modal button listener attached');
  }

  // Telegram settings button in dashboard
  const telegramBtn = document.getElementById('telegramSettingsBtn');
  if (telegramBtn) {
    telegramBtn.addEventListener('click', openTelegramSettings);
    console.log('✅ Telegram settings button listener attached');
  } else {
    console.warn('⚠️ Telegram settings button not found');
  }
}

// Open Telegram Settings Modal
async function openTelegramSettings() {
  console.log('📱 Opening Telegram settings modal...');
  const modal = document.getElementById('telegramSettingsModal');
  if (modal) {
    console.log('✅ Modal element found');
    modal.classList.add('active');
    console.log('✅ Active class added');
    await loadTelegramChatIds();
  } else {
    console.error('❌ Telegram settings modal not found in DOM');
  }
}

// Close Telegram Settings Modal
function closeTelegramSettings() {
  const modal = document.getElementById('telegramSettingsModal');
  if (modal) {
    modal.classList.remove('active');
  }
}

// Load and display configured chat IDs
async function loadTelegramChatIds() {
  try {
    const configs = await getTelegramConfigurations();

    const container = document.getElementById('chatIdsList');
    if (!container) return;

    if (configs.length === 0) {
      container.innerHTML = '<div style="color: #9ca3af;">No admins configured yet</div>';
      return;
    }

    container.innerHTML = configs.map(config => `
      <div style="display: flex; justify-content: space-between; align-items: center; padding: 0.5rem; background: white; border-radius: 0.375rem; margin-bottom: 0.5rem; border: 1px solid #e5e7eb;">
        <div>
          <div style="font-weight: 500; color: #1f2937;">${config.telegram_username || 'Admin'}</div>
          <div style="font-size: 0.75rem; color: #6b7280;">ID: ${config.telegram_chat_id}</div>
        </div>
        <button
          type="button"
          class="remove-chat-btn"
          data-config-id="${config.id}"
          style="padding: 0.5rem 0.75rem; border: none; border-radius: 0.375rem; cursor: pointer; font-size: 0.75rem; background: #ef4444; color: white;"
        >
          Remove
        </button>
      </div>
    `).join('');

    // Add event listeners to remove buttons
    document.querySelectorAll('.remove-chat-btn').forEach(btn => {
      btn.addEventListener('click', handleRemoveChatId);
    });
  } catch (err) {
    console.error('Error loading chat IDs:', err);
    const container = document.getElementById('chatIdsList');
    if (container) {
      container.innerHTML = '<div style="color: #ef4444;">Error loading configurations</div>';
    }
  }
}

// Test connection and save everything
async function handleTestAndSave() {
  const token = document.getElementById('botTokenInput')?.value?.trim();
  const chatId = document.getElementById('chatIdInput')?.value?.trim();
  const username = document.getElementById('adminUsernameInput')?.value?.trim();

  // Validation
  if (!token) {
    showStatus('❌ Bot token is required', 'error');
    return;
  }

  if (!chatId) {
    showStatus('❌ Chat ID is required', 'error');
    return;
  }

  if (!currentAdminId) {
    showStatus('❌ Admin ID not found', 'error');
    return;
  }

  try {
    const btn = document.getElementById('testSaveBtn');
    btn.disabled = true;
    btn.textContent = '⏳ Testing...';

    // Step 1: Test connection
    const testResult = await testTelegramConnection(token, chatId);
    if (!testResult.success) {
      showStatus(`❌ Connection test failed: ${testResult.message}`, 'error');
      btn.disabled = false;
      btn.textContent = '🧪 Test & Save';
      return;
    }

    showStatus('✅ Connection successful! Saving...', 'success');

    // Step 2: Save bot token
    await saveTelegramBotToken(token);
    console.log('✅ Bot token saved');

    // Step 3: Add chat ID
    await addTelegramChatId(currentAdminId, chatId, username || null);
    console.log('✅ Chat ID added');

    // Success
    showStatus('✅ Setup complete! Telegram notifications enabled', 'success');

    // Clear inputs
    document.getElementById('botTokenInput').value = '';
    document.getElementById('chatIdInput').value = '';
    document.getElementById('adminUsernameInput').value = '';

    // Reload chat IDs list
    await loadTelegramChatIds();

    // Auto close after 2 seconds
    setTimeout(() => {
      closeTelegramSettings();
    }, 2000);
  } catch (err) {
    console.error('Error during setup:', err);
    if (err.message && err.message.includes('duplicate')) {
      showStatus('❌ This chat ID is already configured', 'error');
    } else {
      showStatus(`❌ Setup failed: ${err.message}`, 'error');
    }
  } finally {
    const btn = document.getElementById('testSaveBtn');
    btn.disabled = false;
    btn.textContent = '🧪 Test & Save';
  }
}

// Show status message
function showStatus(message, type = 'info') {
  const statusDiv = document.getElementById('setupStatus');
  statusDiv.style.display = 'block';
  statusDiv.textContent = message;

  if (type === 'success') {
    statusDiv.style.background = '#dcfce7';
    statusDiv.style.color = '#166534';
    statusDiv.style.border = '1px solid #bbf7d0';
  } else if (type === 'error') {
    statusDiv.style.background = '#fee2e2';
    statusDiv.style.color = '#991b1b';
    statusDiv.style.border = '1px solid #fecaca';
  } else {
    statusDiv.style.background = '#dbeafe';
    statusDiv.style.color = '#1e40af';
    statusDiv.style.border = '1px solid #bfdbfe';
  }

  // Auto hide after 5 seconds
  setTimeout(() => {
    statusDiv.style.display = 'none';
  }, 5000);
}

// Remove Chat ID
async function handleRemoveChatId(event) {
  const configId = event.target.dataset.configId;

  if (!confirm('Remove this admin from notifications?')) {
    return;
  }

  try {
    const btn = event.target;
    btn.disabled = true;
    btn.textContent = 'Removing...';

    await removeTelegramChatId(configId);

    showStatus('✅ Admin removed successfully', 'success');
    await loadTelegramChatIds();
  } catch (err) {
    console.error('Error removing chat ID:', err);
    showStatus(`❌ Failed to remove: ${err.message}`, 'error');
  }
}

// Modal closing on background click and initialization
document.addEventListener('DOMContentLoaded', () => {
  console.log('🎯 Telegram settings DOMContentLoaded event fired');

  const modal = document.getElementById('telegramSettingsModal');
  if (modal) {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        closeTelegramSettings();
      }
    });
    console.log('✅ Modal background click listener attached');
  } else {
    console.warn('⚠️ Modal element not found');
  }

  // Initialize when ready
  setTimeout(() => {
    console.log('🚀 Initializing Telegram settings...');
    initTelegramSettings();
  }, 500);
});
