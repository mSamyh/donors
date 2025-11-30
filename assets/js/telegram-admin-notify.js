// Telegram Admin Notification Service
// Handles sending notifications to configured admin chat IDs

let telegramConfig = null;
let supabaseClientTelegram = null;

// Initialize Telegram service on page load
async function initTelegramService() {
  try {
    supabaseClientTelegram = await getSupabaseClient();
    await loadTelegramConfig();
  } catch (err) {
    console.error('Telegram service init error:', err);
  }
}

// Load Telegram configuration from database
async function loadTelegramConfig() {
  try {
    const { data: configs, error } = await supabaseClientTelegram
      .from('admin_telegram_config')
      .select('*')
      .eq('is_active', true);

    if (error) {
      console.error('Error loading Telegram config:', error);
      return null;
    }

    telegramConfig = configs || [];
    console.log(`✅ Loaded ${telegramConfig.length} active Telegram configurations`);
    return telegramConfig;
  } catch (err) {
    console.error('Telegram config load error:', err);
    return null;
  }
}

// Get bot token from database (first active config)
async function getTelegramBotToken() {
  try {
    // First, try to get from sessionStorage (for performance)
    const cachedToken = sessionStorage.getItem('telegram_bot_token');
    if (cachedToken) {
      console.log('✅ Using cached bot token from sessionStorage');
      return cachedToken;
    }

    // Otherwise fetch from database
    const { data: botConfig, error } = await supabaseClientTelegram
      .from('telegram_bot_token')
      .select('token')
      .eq('is_active', true)
      .limit(1);

    if (error) {
      console.error('Error fetching bot token:', error);
      return null;
    }

    if (botConfig && botConfig.length > 0 && botConfig[0]?.token) {
      console.log('✅ Got bot token from database');
      sessionStorage.setItem('telegram_bot_token', botConfig[0].token);
      return botConfig[0].token;
    }

    console.warn('⚠️ No bot token found in database');
    return null;
  } catch (err) {
    console.error('Bot token fetch error:', err);
    return null;
  }
}

// Send Telegram notification to all configured admins
async function sendTelegramNotification(action, description) {
  // Don't block the main operation if Telegram fails
  try {
    // Reload config to get latest settings
    await loadTelegramConfig();

    if (!telegramConfig || telegramConfig.length === 0) {
      console.log('No active Telegram configurations');
      return false;
    }

    // Get bot token
    const botToken = await getTelegramBotToken();
    if (!botToken) {
      console.warn('No Telegram bot token configured');
      return false;
    }

    // Format the message
    const timestamp = new Date().toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    });

    const message = `
📝 *Admin Activity*
🔔 *Action:* ${escapeMarkdown(action)}
📌 *Details:* ${escapeMarkdown(description)}
🕐 *Time:* ${timestamp}
    `.trim();

    // Send to all active chat IDs
    let successCount = 0;
    let failedCount = 0;

    for (const config of telegramConfig) {
      try {
        const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: config.telegram_chat_id,
            text: message,
            parse_mode: 'Markdown'
          })
        });

        if (response.ok) {
          successCount++;
          // Log successful notification to database
          await logAdminNotification(config.admin_id, action, description, true, null);
        } else {
          failedCount++;
          const errorData = await response.json();
          const errorMsg = errorData.description || 'Unknown error';
          console.warn(`Failed to send to chat ${config.telegram_chat_id}:`, errorMsg);
          await logAdminNotification(config.admin_id, action, description, false, errorMsg);
        }
      } catch (err) {
        failedCount++;
        console.error(`Error sending to chat ${config.telegram_chat_id}:`, err);
        await logAdminNotification(config.admin_id, action, description, false, err.message);
      }
    }

    console.log(`📊 Telegram notifications sent: ${successCount} success, ${failedCount} failed`);
    return successCount > 0;
  } catch (err) {
    console.error('Telegram notification error (non-blocking):', err);
    return false;
  }
}

// Log notification attempt to database for auditing
async function logAdminNotification(adminId, actionType, message, success, errorMsg = null) {
  try {
    await supabaseClientTelegram
      .from('admin_notifications')
      .insert({
        admin_id: adminId,
        notification_type: 'telegram',
        title: actionType,
        message: message,
        action_type: actionType,
        telegram_sent: success,
        telegram_error: errorMsg,
        status: success ? 'sent' : 'failed'
      });
  } catch (err) {
    console.error('Error logging notification:', err);
  }
}

// Escape special characters for Telegram Markdown
function escapeMarkdown(text) {
  if (!text) return '';
  return String(text)
    .replace(/[_*[\]()~`>#+=|{}.!-]/g, '\\$&');
}

// Update Telegram configuration (add new chat ID)
async function addTelegramChatId(adminId, chatId, username = null) {
  try {
    const { data, error } = await supabaseClientTelegram
      .from('admin_telegram_config')
      .insert({
        admin_id: adminId,
        telegram_chat_id: chatId,
        telegram_username: username,
        is_active: true
      });

    if (error) {
      throw error;
    }

    // Reload config
    await loadTelegramConfig();
    return true;
  } catch (err) {
    console.error('Error adding Telegram chat ID:', err);
    throw err;
  }
}

// Remove Telegram configuration (remove chat ID)
async function removeTelegramChatId(configId) {
  try {
    const { error } = await supabaseClientTelegram
      .from('admin_telegram_config')
      .delete()
      .eq('id', configId);

    if (error) {
      throw error;
    }

    // Reload config
    await loadTelegramConfig();
    return true;
  } catch (err) {
    console.error('Error removing Telegram chat ID:', err);
    throw err;
  }
}

// Toggle Telegram notifications for a chat ID
async function toggleTelegramChatId(configId, isActive) {
  try {
    const { error } = await supabaseClientTelegram
      .from('admin_telegram_config')
      .update({ is_active: isActive })
      .eq('id', configId);

    if (error) {
      throw error;
    }

    // Reload config
    await loadTelegramConfig();
    return true;
  } catch (err) {
    console.error('Error toggling Telegram chat ID:', err);
    throw err;
  }
}

// Get all Telegram configurations
async function getTelegramConfigurations() {
  try {
    const { data: configs, error } = await supabaseClientTelegram
      .from('admin_telegram_config')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      throw error;
    }

    return configs || [];
  } catch (err) {
    console.error('Error fetching Telegram configurations:', err);
    return [];
  }
}

// Save bot token
async function saveTelegramBotToken(token) {
  try {
    // First, delete any existing token
    await supabaseClientTelegram
      .from('telegram_bot_token')
      .delete()
      .gt('id', 0);

    // Insert new token
    const { error } = await supabaseClientTelegram
      .from('telegram_bot_token')
      .insert({
        token: token,
        is_active: true
      });

    if (error) {
      throw error;
    }

    // Update session storage
    sessionStorage.setItem('telegram_bot_token', token);

    return true;
  } catch (err) {
    console.error('Error saving bot token:', err);
    throw err;
  }
}

// Test Telegram connection
async function testTelegramConnection(token, chatId) {
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: '✅ Telegram bot connection test successful!',
        parse_mode: 'Markdown'
      })
    });

    if (response.ok) {
      return { success: true, message: 'Connection successful!' };
    } else {
      const errorData = await response.json();
      return { success: false, message: errorData.description || 'Connection failed' };
    }
  } catch (err) {
    return { success: false, message: err.message };
  }
}

// Send notification for new donor registration
async function sendNewRegistrationNotification(donorName, bloodType, mobile) {
  try {
    console.log('🔔 NEW REGISTRATION NOTIFICATION TRIGGERED');
    console.log('Donor:', donorName, 'Blood Type:', bloodType, 'Mobile:', mobile);

    // Reload config to get latest settings
    console.log('Loading Telegram configurations...');
    await loadTelegramConfig();

    if (!telegramConfig || telegramConfig.length === 0) {
      console.warn('❌ No active Telegram configurations for registration notification');
      return false;
    }

    console.log(`✅ Found ${telegramConfig.length} active Telegram configurations`);

    // Get bot token
    console.log('Fetching bot token...');
    const botToken = await getTelegramBotToken();
    if (!botToken) {
      console.warn('❌ No Telegram bot token configured');
      return false;
    }

    console.log('✅ Bot token retrieved successfully');

    const timestamp = new Date().toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    });

    const message = `
👤 *New Donor Registration*
📝 *Name:* ${escapeMarkdown(donorName)}
🩸 *Blood Type:* ${escapeMarkdown(bloodType)}
📱 *Mobile:* ${escapeMarkdown(mobile)}
🕐 *Time:* ${timestamp}

⚠️ *Action Required:* Login to admin dashboard to approve/reject this donor
    `.trim();

    let successCount = 0;

    for (const config of telegramConfig) {
      try {
        const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: config.telegram_chat_id,
            text: message,
            parse_mode: 'Markdown'
          })
        });

        if (response.ok) {
          successCount++;
          await logAdminNotification(config.admin_id, 'New Registration', `${donorName} (${bloodType}) registered`, true, null);
        } else {
          const errorData = await response.json();
          const errorMsg = errorData.description || 'Unknown error';
          await logAdminNotification(config.admin_id, 'New Registration', `${donorName} registered`, false, errorMsg);
        }
      } catch (err) {
        console.error(`Error sending registration notification to chat ${config.telegram_chat_id}:`, err);
      }
    }

    console.log(`✅ Registration notification sent to ${successCount}/${telegramConfig.length} admins`);
    return successCount > 0;
  } catch (err) {
    console.error('Registration notification error (non-blocking):', err);
    return false;
  }
}

// Send notification for new blood request
async function sendNewBloodRequestNotification(bloodType, urgencyLevel, requesterName, unitsNeeded) {
  try {
    // Reload config to get latest settings
    await loadTelegramConfig();

    if (!telegramConfig || telegramConfig.length === 0) {
      console.log('No active Telegram configurations for blood request notification');
      return false;
    }

    // Get bot token
    const botToken = await getTelegramBotToken();
    if (!botToken) {
      console.warn('No Telegram bot token configured');
      return false;
    }

    const timestamp = new Date().toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    });

    const urgencyEmoji = urgencyLevel === 'critical' ? '🚨' : urgencyLevel === 'high' ? '⚠️' : urgencyLevel === 'medium' ? '📢' : '📌';

    const message = `
${urgencyEmoji} *New Blood Request*
🩸 *Blood Type:* ${escapeMarkdown(bloodType)}
🚨 *Urgency:* ${escapeMarkdown(urgencyLevel.toUpperCase())}
👤 *Requester:* ${escapeMarkdown(requesterName)}
📦 *Units Needed:* ${unitsNeeded}
🕐 *Time:* ${timestamp}

💬 *Action:* Check admin dashboard for more details
    `.trim();

    let successCount = 0;

    for (const config of telegramConfig) {
      try {
        const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: config.telegram_chat_id,
            text: message,
            parse_mode: 'Markdown'
          })
        });

        if (response.ok) {
          successCount++;
          await logAdminNotification(config.admin_id, 'New Blood Request', `${bloodType} - ${urgencyLevel} - ${unitsNeeded} units`, true, null);
        } else {
          const errorData = await response.json();
          const errorMsg = errorData.description || 'Unknown error';
          await logAdminNotification(config.admin_id, 'New Blood Request', `${bloodType} request`, false, errorMsg);
        }
      } catch (err) {
        console.error(`Error sending blood request notification to chat ${config.telegram_chat_id}:`, err);
      }
    }

    console.log(`✅ Blood request notification sent to ${successCount}/${telegramConfig.length} admins`);
    return successCount > 0;
  } catch (err) {
    console.error('Blood request notification error (non-blocking):', err);
    return false;
  }
}

// Send notification for donor profile update
async function sendProfileUpdateNotification(donorName, bloodType, updateDetails) {
  try {
    // Reload config to get latest settings
    await loadTelegramConfig();

    if (!telegramConfig || telegramConfig.length === 0) {
      console.log('No active Telegram configurations for profile update notification');
      return false;
    }

    // Get bot token
    const botToken = await getTelegramBotToken();
    if (!botToken) {
      console.warn('No Telegram bot token configured');
      return false;
    }

    const timestamp = new Date().toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    });

    const message = `
✏️ *Donor Profile Updated*
👤 *Name:* ${escapeMarkdown(donorName)}
🩸 *Blood Type:* ${escapeMarkdown(bloodType)}
📝 *Updated:* ${escapeMarkdown(updateDetails)}
🕐 *Time:* ${timestamp}
    `.trim();

    let successCount = 0;

    for (const config of telegramConfig) {
      try {
        const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: config.telegram_chat_id,
            text: message,
            parse_mode: 'Markdown'
          })
        });

        if (response.ok) {
          successCount++;
          await logAdminNotification(config.admin_id, 'Profile Update', `${donorName} profile updated`, true, null);
        } else {
          const errorData = await response.json();
          const errorMsg = errorData.description || 'Unknown error';
          await logAdminNotification(config.admin_id, 'Profile Update', `${donorName} profile`, false, errorMsg);
        }
      } catch (err) {
        console.error(`Error sending profile update notification to chat ${config.telegram_chat_id}:`, err);
      }
    }

    console.log(`✅ Profile update notification sent to ${successCount}/${telegramConfig.length} admins`);
    return successCount > 0;
  } catch (err) {
    console.error('Profile update notification error (non-blocking):', err);
    return false;
  }
}

// Initialize on script load
initTelegramService();
