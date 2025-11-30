// Telegram notification setup helper
// This script helps donors set up their Telegram chat ID for notifications

const telegramBotUsername = 'BloodDonorsBot'; // Replace with your actual bot username

async function setupTelegramNotifications() {
  // Get the bot token from environment or localStorage
  const botToken = localStorage.getItem('telegramBotToken');
  
  if (!botToken) {
    console.log('Telegram bot not configured. Please set up the bot first.');
    return;
  }

  // Provide instructions for the user
  const instructions = `
    To receive Telegram notifications for blood requests:
    
    1. Open Telegram and find the bot: @${telegramBotUsername}
    2. Send the command: /start
    3. The bot will provide you with your Chat ID
    4. Click the button to save your Chat ID to your donor profile
  `;

  console.log(instructions);
}

// Function to save telegram chat ID to donor profile
async function saveTelegramChatId(chatId, supabaseClient) {
  try {
    const { data: { user } } = await supabaseClient.auth.getUser();
    if (!user) {
      console.error('User not authenticated');
      return false;
    }

    // Find donor by user_id
    const { data: donor, error: donorError } = await supabaseClient
      .from('donors')
      .select('id')
      .eq('user_id', user.id)
      .single();

    if (donorError || !donor) {
      console.error('Donor profile not found');
      return false;
    }

    // Update donor with telegram chat ID
    const { error: updateError } = await supabaseClient
      .from('donors')
      .update({ telegram_chat_id: chatId })
      .eq('id', donor.id);

    if (updateError) {
      console.error('Error saving Telegram chat ID:', updateError);
      return false;
    }

    console.log('Telegram chat ID saved successfully');
    return true;
  } catch (err) {
    console.error('Error in saveTelegramChatId:', err);
    return false;
  }
}
