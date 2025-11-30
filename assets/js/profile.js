let supabaseClient = null;

let currentDonor = null;
let currentUser = null;
let isEditMode = false;
let lastDonationDateListenerAdded = false;
let atollsLoaded = false;

// Calculate availability based on 90-day rule
function getAvailabilityInfo(lastDonated) {
  if (!lastDonated) {
    return {
      status: 'no_history',
      label: '',
      daysUntilVisible: null,
    };
  }

  const donatedDate = new Date(lastDonated);
  if (Number.isNaN(donatedDate.getTime())) {
    return {
      status: 'no_history',
      label: '',
      daysUntilVisible: null,
    };
  }

  const diffDays = Math.floor((Date.now() - donatedDate.getTime()) / (24 * 60 * 60 * 1000));

  if (diffDays >= 90) {
    return {
      status: 'available',
      label: '✅ Available',
      daysUntilVisible: 0,
    };
  }

  return {
    status: 'resting',
    label: `⏳ Available in ${90 - diffDays} day${90 - diffDays === 1 ? '' : 's'}`,
    daysUntilVisible: 90 - diffDays,
  };
}

// Load atolls into the atoll dropdown
async function loadDonorAtolls() {
  if (atollsLoaded) return;

  try {
    const { data, error } = await supabaseClient
      .from('maldivian_locations')
      .select('atoll_code, atoll_name')
      .order('atoll_code')
      .throwOnError();

    if (error) {
      console.error('Error loading atolls:', error);
      return;
    }

    const atollSelect = document.getElementById('donorAtoll');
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
    atollSelect.addEventListener('change', loadDonorIslandsByAtoll);

    atollsLoaded = true;
  } catch (err) {
    console.error('Error in loadDonorAtolls:', err);
  }
}

// Load islands for selected atoll
async function loadDonorIslandsByAtoll() {
  const atollSelect = document.getElementById('donorAtoll');
  const islandSelect = document.getElementById('donorIsland');
  const selectedAtoll = atollSelect.value;

  // Reset island select (keep placeholder)
  islandSelect.innerHTML = '<option value="">-- Select Island --</option>';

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
    console.error('Error in loadDonorIslandsByAtoll:', err);
  }
}

// Load donor profile on page load
window.addEventListener('DOMContentLoaded', async () => {
  const hideLoading = () => {
    const overlay = document.getElementById('loadingOverlay');
    if (overlay) overlay.style.display = 'none';
  };

  try {
    // Get fresh Supabase client
    console.log('Loading profile page...');

    if (!window.supabaseClient) {
      console.error('❌ window.supabaseClient not available, waiting...');
    }

    const client = await getSupabaseClient();

    if (!client) {
      throw new Error('getSupabaseClient() returned undefined');
    }

    supabaseClient = client; // Set global for other functions to use

    console.log('✅ Supabase client ready');

    // Get fresh session every time (not cached)
    const { data: { session }, error: sessionError } = await client.auth.getSession();

    if (sessionError) {
      console.error('❌ Session error:', sessionError);
      showError('Session error: ' + sessionError.message);
      window.location.href = 'login-user.html';
      return;
    }

    if (!session?.user) {
      console.log('❌ No session found, redirecting to login');
      window.location.href = 'login-user.html';
      return;
    }

    console.log('✅ User session found:', session.user.id);
    currentUser = session.user;

    // Get donor info by user_id
    const { data: donors, error: donorError } = await client
      .from('donors')
      .select('*')
      .eq('user_id', currentUser.id)
      .single();

    if (donorError || !donors) {
      console.error('Donor fetch error:', donorError);
      showMessage('No donor profile found. Please register first.', 'error');
      setTimeout(() => {
        window.location.href = 'register.html';
      }, 2000);
      return;
    }

    console.log('Donor loaded:', donors.id);
    currentDonor = donors;

    // Load atolls first, then load profile data
    console.log('Loading atolls and profile data...');
    await loadDonorAtolls();
    await loadProfileData();
    await loadProfilePicture();
    await loadDonationHistory();
    setupProfilePictureUpload();
    setupModeToggle();

    console.log('✅ Profile loaded successfully');
  } catch (err) {
    console.error('❌ Profile loading error:', err);
    showMessage('Error loading profile: ' + err.message, 'error');
  } finally {
    // Always hide loading overlay
    hideLoading();
  }
});

async function loadProfileData() {
  if (!currentDonor) return;

  // Update avatar (both views)
  const initial = (currentDonor.name || 'D').charAt(0).toUpperCase();
  document.getElementById('profileAvatarText').textContent = initial;
  document.getElementById('profileAvatarTextEdit').textContent = initial;

  // Update profile headers (both views)
  document.getElementById('profileName').textContent = currentDonor.name || 'Unnamed Donor';
  document.getElementById('profileNameEdit').textContent = currentDonor.name || 'Unnamed Donor';

  document.getElementById('profileBloodType').textContent = currentDonor.blood_type || '--';
  document.getElementById('profileBloodTypeEdit').textContent = currentDonor.blood_type || '--';

  // Show approval status and availability
  const status = currentDonor.status || 'pending';
  let statusText = '';
  if (status === 'pending') {
    statusText = '⏳ Pending Approval';
  } else if (status === 'approved') {
    statusText = '✅ Approved';
  } else if (status === 'rejected') {
    statusText = '❌ Rejected';
  }

  // Add availability info
  const availabilityInfo = getAvailabilityInfo(currentDonor.last_donated);
  if (availabilityInfo.label) {
    statusText += ' • ' + availabilityInfo.label;
  }

  document.getElementById('profileStatus').textContent = statusText;
  document.getElementById('profileStatusEdit').textContent = statusText;

  // Update read-only view info cards
  if (currentDonor.last_donated) {
    document.getElementById('readOnlyLastDonation').textContent = new Date(currentDonor.last_donated).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  } else {
    document.getElementById('readOnlyLastDonation').textContent = '—';
  }

  document.getElementById('readOnlyMobile').textContent = currentDonor.contact_no || '—';

  const location = currentDonor.island && currentDonor.atoll
    ? `${currentDonor.island}, ${currentDonor.atoll}`
    : (currentDonor.island || currentDonor.atoll || '—');
  document.getElementById('readOnlyLocation').textContent = location;

  document.getElementById('readOnlyJoined').textContent = currentDonor.created_at
    ? new Date(currentDonor.created_at).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric'
      })
    : '—';

  // Load form fields
  document.getElementById('donorName').value = currentDonor.name || '';
  document.getElementById('donorBloodType').value = currentDonor.blood_type || '';
  document.getElementById('contactNo').value = currentDonor.contact_no || '';
  document.getElementById('lastDonationDate').value = currentDonor.last_donated || '';

  // Load first time donor checkbox
  const isFirstTimeDonorCheckbox = document.getElementById('isFirstTimeDonor');
  isFirstTimeDonorCheckbox.checked = currentDonor.is_first_time_donor === true;

  // Disable first time donor checkbox if last_donated is set
  if (currentDonor.last_donated) {
    isFirstTimeDonorCheckbox.disabled = true;
    document.getElementById('lastDonationDate').min = currentDonor.last_donated;
  } else {
    isFirstTimeDonorCheckbox.disabled = false;
  }

  // Add listener to disable first time donor checkbox when date is set
  // Add listener only once to prevent duplicates
  if (!lastDonationDateListenerAdded) {
    document.getElementById('lastDonationDate').addEventListener('change', function() {
      if (this.value) {
        isFirstTimeDonorCheckbox.disabled = true;
        isFirstTimeDonorCheckbox.checked = false;
      } else {
        isFirstTimeDonorCheckbox.disabled = false;
      }
    });
    lastDonationDateListenerAdded = true;
  }

  // Load and set atoll/island dropdowns
  if (currentDonor.atoll) {
    document.getElementById('donorAtoll').value = currentDonor.atoll;
    // Trigger island loading for the selected atoll
    await loadDonorIslandsByAtoll();
    // Set the island after islands are loaded
    if (currentDonor.island) {
      document.getElementById('donorIsland').value = currentDonor.island;
    }
  }

  // Handle availability toggle
  const availabilityToggle = document.getElementById('isAvailableToggle');
  const availabilityMessage = document.getElementById('availabilityMessage');

  // Check if donor has passed 90-day threshold
  const daysSinceDonation = currentDonor.last_donated
    ? Math.floor((Date.now() - new Date(currentDonor.last_donated).getTime()) / (24 * 60 * 60 * 1000))
    : 0;
  const canToggle = !currentDonor.last_donated || daysSinceDonation >= 90;

  if (canToggle) {
    // Donor is eligible - allow toggle
    availabilityToggle.disabled = false;
    // Check if donor is explicitly marked as available (true)
    const isAvailable = currentDonor.is_available === true;
    availabilityToggle.dataset.available = isAvailable ? 'true' : 'false';
    console.log('Availability check - is_available value:', currentDonor.is_available, 'Result:', isAvailable);

    if (isAvailable) {
      availabilityToggle.style.background = '#10b981';
      document.getElementById('availabilityToggleText').textContent = '🟢 Available';
      availabilityMessage.textContent = '✅ You are available. You will receive blood request notifications.';
      // Update read-only view
      document.getElementById('readOnlyToggleText').textContent = '🟢 Available';
      document.getElementById('readOnlyAvailabilityMessage').textContent = '✅ You are available. You will receive blood request notifications.';
      document.getElementById('readOnlyToggleDisplay').style.background = '#10b981';
    } else {
      availabilityToggle.style.background = '#ef4444';
      document.getElementById('availabilityToggleText').textContent = '⭕ Unavailable';
      availabilityMessage.textContent = '⏸️ You are currently unavailable. Toggle on to receive notifications.';
      // Update read-only view
      document.getElementById('readOnlyToggleText').textContent = '⭕ Unavailable';
      document.getElementById('readOnlyAvailabilityMessage').textContent = '⏸️ You are currently unavailable.';
      document.getElementById('readOnlyToggleDisplay').style.background = '#ef4444';
    }
  } else {
    // Donor is not eligible - disable toggle
    availabilityToggle.disabled = true;
    availabilityToggle.style.background = '#d1d5db';
    availabilityToggle.style.cursor = 'not-allowed';
    document.getElementById('availabilityToggleText').textContent = '⏳ Not Yet Eligible';
    const daysRemaining = 90 - daysSinceDonation;
    availabilityMessage.textContent = `⏳ Available in ${daysRemaining} day${daysRemaining === 1 ? '' : 's'}`;
    // Update read-only view
    document.getElementById('readOnlyToggleText').textContent = '⏳ Not Yet Eligible';
    document.getElementById('readOnlyAvailabilityMessage').textContent = `⏳ Available in ${daysRemaining} day${daysRemaining === 1 ? '' : 's'}`;
    document.getElementById('readOnlyToggleDisplay').style.background = '#d1d5db';
  }
}

// Handle form submission
document.getElementById('profileForm').addEventListener('submit', async (e) => {
  e.preventDefault();

  const saveBtn = document.getElementById('saveBtn');
  const saveBtnText = document.getElementById('saveBtnText');
  const saveBtnLoading = document.getElementById('saveBtnLoading');

  saveBtn.disabled = true;
  saveBtnText.style.display = 'none';
  saveBtnLoading.style.display = 'inline-block';

  try {
    const lastDonationDate = document.getElementById('lastDonationDate').value;
    const isAvailableToggle = document.getElementById('isAvailableToggle');

    const isFirstTimeDonorCheckbox = document.getElementById('isFirstTimeDonor');
    const updateData = {
      name: document.getElementById('donorName').value.trim(),
      blood_type: document.getElementById('donorBloodType').value,
      contact_no: document.getElementById('contactNo').value.trim() || null,
      atoll: document.getElementById('donorAtoll').value.trim() || null,
      island: document.getElementById('donorIsland').value.trim() || null,
      is_available: (isAvailableToggle.dataset.available === 'true') && !isAvailableToggle.disabled,
      is_first_time_donor: isFirstTimeDonorCheckbox.checked && !isFirstTimeDonorCheckbox.disabled
    };

    // Handle donation date changes
    let donationDateChanged = false;
    if (lastDonationDate && lastDonationDate !== (currentDonor.last_donated || '')) {
      // Validate that new date is not older than current last_donated
      if (currentDonor.last_donated) {
        const currentLastDonated = new Date(currentDonor.last_donated);
        const newDonationDate = new Date(lastDonationDate);

        if (newDonationDate < currentLastDonated) {
          showMessage(`Error: New donation date cannot be earlier than your previous donation date (${currentLastDonated.toLocaleDateString()}). Date must be equal to or after that date.`, 'error');
          saveBtn.disabled = false;
          saveBtnText.style.display = 'inline';
          saveBtnLoading.style.display = 'none';
          return;
        }
      }

      donationDateChanged = true;
      updateData.last_donated = lastDonationDate;
    }

    // Update donor profile
    const { error: updateError } = await supabaseClient
      .from('donors')
      .update(updateData)
      .eq('id', currentDonor.id);

    if (updateError) {
      showMessage('Error saving profile: ' + updateError.message, 'error');
      return;
    }

    // If donation date was changed, add it to history
    if (donationDateChanged) {
      const { error: historyError } = await supabaseClient
        .from('donation_history')
        .insert([{
          donor_id: currentDonor.id,
          donation_date: lastDonationDate,
          blood_type: updateData.blood_type
        }]);

      if (historyError) {
        // Handle duplicate date error
        if (historyError.code === '23505') {
          showMessage('This donor already has a record for this date', 'error');
          // Revert the last_donated update
          await supabaseClient
            .from('donors')
            .update({ last_donated: currentDonor.last_donated || null })
            .eq('id', currentDonor.id);
          return;
        } else {
          showMessage('Error adding donation to history: ' + historyError.message, 'error');
          return;
        }
      }
    }

    currentDonor = { ...currentDonor, ...updateData };

    // Send Telegram notification to admin about profile update
    const updateDetails = Object.keys(updateData)
      .filter(key => updateData[key] !== currentDonor[key])
      .map(key => `${key}: ${updateData[key]}`)
      .join(', ') || 'Profile updated';

    if (typeof sendProfileUpdateNotification === 'function') {
      sendProfileUpdateNotification(
        updateData.name,
        updateData.blood_type,
        updateDetails
      ).catch(err => {
        console.error('Telegram notification failed (non-blocking):', err);
      });
    }

    showMessage('Profile updated successfully!', 'success');
    loadProfileData();
    await loadDonationHistory();
  } catch (err) {
    showMessage('Error: ' + err.message, 'error');
  } finally {
    saveBtn.disabled = false;
    saveBtnText.style.display = 'inline';
    saveBtnLoading.style.display = 'none';
  }
});

// Handle logout
document.getElementById('logoutBtn').addEventListener('click', async () => {
  try {
    await supabaseClient.auth.signOut();
    window.location.href = 'index.html';
  } catch (err) {
    showMessage('Error logging out: ' + err.message, 'error');
  }
});

// Handle availability toggle click
document.getElementById('isAvailableToggle').addEventListener('click', async (e) => {
  e.preventDefault();

  if (!currentDonor) return;

  const availabilityToggle = e.target.closest('#isAvailableToggle');

  // Only allow toggle if enabled
  if (availabilityToggle.disabled) return;

  try {
    // Toggle the state
    const currentState = availabilityToggle.dataset.available === 'true';
    const newState = !currentState;

    // Update in database
    const { error } = await supabaseClient
      .from('donors')
      .update({ is_available: newState })
      .eq('id', currentDonor.id);

    if (error) {
      showMessage('Error updating availability: ' + error.message, 'error');
      return;
    }

    // Update local state
    currentDonor.is_available = newState;
    availabilityToggle.dataset.available = newState ? 'true' : 'false';

    // Update button styling and text (edit view)
    if (newState) {
      availabilityToggle.style.background = '#10b981';
      document.getElementById('availabilityToggleText').textContent = '🟢 Available';
    } else {
      availabilityToggle.style.background = '#ef4444';
      document.getElementById('availabilityToggleText').textContent = '⭕ Unavailable';
    }

    // Update message immediately (edit view)
    const availabilityMessage = document.getElementById('availabilityMessage');
    if (newState) {
      availabilityMessage.textContent = '✅ You are available. You will receive blood request notifications.';
    } else {
      availabilityMessage.textContent = '⏸️ You are currently unavailable. Toggle on to receive notifications.';
    }

    // Update read-only view
    if (newState) {
      document.getElementById('readOnlyToggleText').textContent = '🟢 Available';
      document.getElementById('readOnlyAvailabilityMessage').textContent = '✅ You are available. You will receive blood request notifications.';
      document.getElementById('readOnlyToggleDisplay').style.background = '#10b981';
    } else {
      document.getElementById('readOnlyToggleText').textContent = '⭕ Unavailable';
      document.getElementById('readOnlyAvailabilityMessage').textContent = '⏸️ You are currently unavailable.';
      document.getElementById('readOnlyToggleDisplay').style.background = '#ef4444';
    }

    // Update the profile header status to reflect toggle change
    const daysSinceDonation = currentDonor.last_donated
      ? Math.floor((Date.now() - new Date(currentDonor.last_donated).getTime()) / (24 * 60 * 60 * 1000))
      : 0;
    const isEligible = !currentDonor.last_donated || daysSinceDonation >= 90;

    const status = currentDonor.status || 'pending';
    let statusText = '';
    if (status === 'pending') {
      statusText = '⏳ Pending Approval';
    } else if (status === 'approved') {
      statusText = '✅ Approved';
    } else if (status === 'rejected') {
      statusText = '❌ Rejected';
    }

    // Show availability based on 90-day rule AND toggle state
    if (isEligible) {
      if (newState) {
        statusText += ' • 🟢 Available';
      } else {
        statusText += ' • ⭕ Unavailable';
      }
    } else {
      const daysRemaining = 90 - daysSinceDonation;
      statusText += ` • ⏳ Available in ${daysRemaining} day${daysRemaining === 1 ? '' : 's'}`;
    }

    document.getElementById('profileStatus').textContent = statusText;

    showMessage('Availability updated successfully!', 'success');
  } catch (err) {
    showMessage('Error: ' + err.message, 'error');
  }
});

// Load donation history
async function loadDonationHistory() {
  if (!currentDonor || !currentDonor.id) {
    console.warn('Current donor not available for loading donation history');
    return;
  }

  try {
    console.log('Loading donation history for donor:', currentDonor.id, currentDonor.name);
    const { data: donations, error } = await supabaseClient
      .from('donation_history')
      .select('*')
      .eq('donor_id', currentDonor.id)
      .order('donation_date', { ascending: false });

    if (error) {
      console.error('Error loading donation history:', error);
      document.getElementById('donationHistory').innerHTML = '<div class="empty-state" style="text-align: center; padding: 2rem; color: #666666;">Error loading donation history</div>';
      document.getElementById('readOnlyDonationHistory').innerHTML = '<div class="empty-state" style="text-align: center; padding: 2rem; color: #666666;">Error loading donation history</div>';
      return;
    }

    const historyContainer = document.getElementById('donationHistory');
    const readOnlyHistoryContainer = document.getElementById('readOnlyDonationHistory');
    const totalDonationsCount = donations ? donations.length : 0;

    console.log('Donations loaded:', totalDonationsCount, 'donations found');

    // Update total donations in read-only view
    document.getElementById('readOnlyTotalDonations').textContent = totalDonationsCount;

    if (!donations || donations.length === 0) {
      historyContainer.innerHTML = '<div class="empty-state" style="text-align: center; padding: 2rem; color: #666666;">No donation records yet</div>';
      readOnlyHistoryContainer.innerHTML = '<div class="empty-state" style="text-align: center; padding: 2rem; color: #666666;">No donation records yet</div>';
      return;
    }

    const donationHTML = donations.map(donation => {
      const date = new Date(donation.donation_date);
      const daysAgo = Math.floor((new Date() - date) / (1000 * 60 * 60 * 24));
      let daysText = '';
      if (daysAgo === 0) {
        daysText = 'Today';
      } else if (daysAgo === 1) {
        daysText = '1 day ago';
      } else if (daysAgo < 30) {
        daysText = `${daysAgo} days ago`;
      } else if (daysAgo < 365) {
        const monthsAgo = Math.floor(daysAgo / 30);
        daysText = `${monthsAgo} month${monthsAgo > 1 ? 's' : ''} ago`;
      } else {
        const yearsAgo = Math.floor(daysAgo / 365);
        daysText = `${yearsAgo} year${yearsAgo > 1 ? 's' : ''} ago`;
      }

      return `
        <div style="display: flex; justify-content: space-between; align-items: center; padding: 1rem; margin-bottom: 0.5rem; background: #f9fafb; border-radius: 0.5rem;">
          <div>
            <div style="font-weight: 600; color: #1a1a1a; margin-bottom: 0.25rem;">${date.toLocaleDateString('en-US', {
              year: 'numeric',
              month: 'short',
              day: 'numeric'
            })}</div>
            <div style="font-size: 0.85rem; color: #666666;">${daysText}</div>
          </div>
          <button class="delete-donation-btn btn-logout" data-donation-id="${donation.id}" style="padding: 0.4rem 0.8rem; font-size: 0.85rem; background: #fee2e2; color: #991b1b; border: 1px solid #fecaca;">Delete</button>
        </div>
      `;
    }).join('');

    historyContainer.innerHTML = donationHTML;

    // Add event listeners for delete buttons using event delegation
    historyContainer.querySelectorAll('.delete-donation-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        // Get the button element itself, not any child element
        const button = e.currentTarget;
        const donationId = button.getAttribute('data-donation-id');
        console.log('Delete button clicked for donation:', donationId);
        deleteDonation(donationId);
      });
    });

    // Read-only view - show donations without delete buttons
    const readOnlyHTML = donations.map(donation => {
      const date = new Date(donation.donation_date);
      const daysAgo = Math.floor((new Date() - date) / (1000 * 60 * 60 * 24));
      let daysText = '';
      if (daysAgo === 0) {
        daysText = 'Today';
      } else if (daysAgo === 1) {
        daysText = '1 day ago';
      } else if (daysAgo < 30) {
        daysText = `${daysAgo} days ago`;
      } else if (daysAgo < 365) {
        const monthsAgo = Math.floor(daysAgo / 30);
        daysText = `${monthsAgo} month${monthsAgo > 1 ? 's' : ''} ago`;
      } else {
        const yearsAgo = Math.floor(daysAgo / 365);
        daysText = `${yearsAgo} year${yearsAgo > 1 ? 's' : ''} ago`;
      }

      return `
        <div style="display: flex; justify-content: space-between; align-items: center; padding: 1rem; margin-bottom: 0.5rem; background: #f9fafb; border-radius: 0.5rem;">
          <div>
            <div style="font-weight: 600; color: #1a1a1a; margin-bottom: 0.25rem;">${date.toLocaleDateString('en-US', {
              year: 'numeric',
              month: 'short',
              day: 'numeric'
            })}</div>
            <div style="font-size: 0.85rem; color: #666666;">${daysText}</div>
          </div>
        </div>
      `;
    }).join('');

    readOnlyHistoryContainer.innerHTML = readOnlyHTML;
  } catch (err) {
    console.error('Error loading donation history:', err);
    document.getElementById('donationHistory').innerHTML = '<div class="empty-state" style="text-align: center; padding: 2rem; color: #666666;">Error loading donation history</div>';
    document.getElementById('readOnlyDonationHistory').innerHTML = '<div class="empty-state" style="text-align: center; padding: 2rem; color: #666666;">Error loading donation history</div>';
  }
}

// Setup mode toggle between read-only and edit
function setupModeToggle() {
  const readOnlyView = document.getElementById('readOnlyView');
  const editView = document.getElementById('editView');
  const editBtn = document.getElementById('editBtn');
  const cancelEditBtn = document.getElementById('cancelEditBtn');

  // Edit button - switch to edit mode
  editBtn.addEventListener('click', () => {
    isEditMode = true;
    readOnlyView.classList.remove('active');
    editView.classList.add('active');
  });

  // Cancel button - switch back to read-only mode
  cancelEditBtn.addEventListener('click', () => {
    isEditMode = false;
    editView.classList.remove('active');
    readOnlyView.classList.add('active');
  });
}

// Delete donation
async function deleteDonation(donationId) {
  if (!donationId || !currentDonor || !currentDonor.id) {
    showMessage('Error: Invalid donation or donor data', 'error');
    console.error('deleteDonation: Missing data', { donationId, currentDonor });
    return;
  }

  showConfirmDialog('Delete Donation', 'Are you sure you want to delete this donation record?', async () => {
    try {
      console.log('Deleting donation:', donationId);

      const { error } = await supabaseClient
        .from('donation_history')
        .delete()
        .eq('id', donationId);

      if (error) {
        console.error('Delete error:', error);
        showMessage('Error deleting donation: ' + error.message, 'error');
        return;
      }

      console.log('Donation deleted successfully, updating last_donated...');

      // Get the most recent remaining donation date
      const { data: donations, error: fetchError } = await supabaseClient
        .from('donation_history')
        .select('donation_date')
        .eq('donor_id', currentDonor.id)
        .order('donation_date', { ascending: false })
        .limit(1);

      if (fetchError) {
        console.error('Error fetching remaining donations:', fetchError);
      }

      // Update last_donated to the most recent remaining date, or null if no donations left
      const newLastDonated = donations && donations.length > 0 ? donations[0].donation_date : null;
      const { error: updateError } = await supabaseClient
        .from('donors')
        .update({ last_donated: newLastDonated })
        .eq('id', currentDonor.id);

      if (updateError) {
        console.error('Error updating last_donated:', updateError);
      } else {
        console.log('last_donated updated to:', newLastDonated);
      }

      // Update currentDonor object
      if (donations && donations.length > 0) {
        currentDonor.last_donated = donations[0].donation_date;
        document.getElementById('lastDonationDate').value = donations[0].donation_date;
      } else {
        currentDonor.last_donated = null;
        document.getElementById('lastDonationDate').value = '';
      }

      showMessage('Donation record deleted successfully!', 'success');
      await loadDonationHistory();
      await loadProfileData();
    } catch (err) {
      console.error('Exception in deleteDonation:', err);
      showMessage('Error: ' + err.message, 'error');
    }
  });
}

// Make deleteDonation available globally
window.deleteDonation = deleteDonation;

// Load profile picture
async function loadProfilePicture() {
  if (!currentDonor) return;

  try {
    const { data, error } = await supabaseClient
      .from('profile_pictures')
      .select('picture_url')
      .eq('donor_id', currentDonor.id)
      .single();

    if (error || !data) {
      // No picture found, show avatar with initial
      const initial = (currentDonor.name || 'D').charAt(0).toUpperCase();
      document.getElementById('profileAvatarText').textContent = initial;
      document.getElementById('profileAvatarTextEdit').textContent = initial;
      document.getElementById('profilePicture').style.display = 'none';
      document.getElementById('profilePictureEdit').style.display = 'none';
      return;
    }

    // Load the picture in both views
    document.getElementById('profilePicture').src = data.picture_url;
    document.getElementById('profilePicture').style.display = 'block';
    document.getElementById('profileAvatarText').style.display = 'none';

    document.getElementById('profilePictureEdit').src = data.picture_url;
    document.getElementById('profilePictureEdit').style.display = 'block';
    document.getElementById('profileAvatarTextEdit').style.display = 'none';
  } catch (err) {
    console.error('Error loading profile picture:', err);
  }
}

// Setup profile picture upload
function setupProfilePictureUpload() {
  const fileInput = document.getElementById('pictureInput');
  if (!fileInput) return;

  fileInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    // Validate file size (max 5MB)
    if (file.size > 5 * 1024 * 1024) {
      showMessage('Image size must be less than 5MB', 'error');
      return;
    }

    // Validate file type
    if (!file.type.startsWith('image/')) {
      showMessage('Please select a valid image file', 'error');
      return;
    }

    try {
      // Convert to base64 and upload
      const reader = new FileReader();
      reader.onload = async (event) => {
        const base64 = event.target.result;

        // Check if profile picture already exists
        const { data: existingPicture } = await supabaseClient
          .from('profile_pictures')
          .select('id')
          .eq('donor_id', currentDonor.id)
          .single();

        if (existingPicture) {
          // Update existing picture
          const { error } = await supabaseClient
            .from('profile_pictures')
            .update({ picture_url: base64, updated_at: new Date().toISOString() })
            .eq('donor_id', currentDonor.id);

          if (error) throw error;
        } else {
          // Create new picture record
          const { error } = await supabaseClient
            .from('profile_pictures')
            .insert([{
              donor_id: currentDonor.id,
              picture_url: base64
            }]);

          if (error) throw error;
        }

        // Update the display in both views
        document.getElementById('profilePicture').src = base64;
        document.getElementById('profilePicture').style.display = 'block';
        document.getElementById('profileAvatarText').style.display = 'none';

        document.getElementById('profilePictureEdit').src = base64;
        document.getElementById('profilePictureEdit').style.display = 'block';
        document.getElementById('profileAvatarTextEdit').style.display = 'none';

        showMessage('Profile picture updated successfully!', 'success');

        // Reset file input
        fileInput.value = '';
      };

      reader.readAsDataURL(file);
    } catch (err) {
      showMessage('Error uploading picture: ' + err.message, 'error');
    }
  });
}

function showMessage(message, type = 'info') {
  const messageEl = document.getElementById('messageContainer');
  messageEl.textContent = message;
  messageEl.className = 'message ' + type;
  messageEl.classList.remove('hide');

  if (type === 'success') {
    setTimeout(() => {
      messageEl.classList.add('hide');
    }, 3000);
  }
}

function showConfirmDialog(title, message, onConfirm) {
  const dialog = document.getElementById('confirmDialog');
  document.getElementById('confirmTitle').textContent = title;
  document.getElementById('confirmMessage').textContent = message;

  dialog.classList.add('active');
  dialog.removeAttribute('hidden');

  const handleConfirm = async () => {
    cleanup();
    await onConfirm();
  };

  const handleCancel = () => {
    cleanup();
  };

  const cleanup = () => {
    dialog.classList.remove('active');
    dialog.setAttribute('hidden', '');
    document.getElementById('confirmOk').removeEventListener('click', handleConfirm);
    document.getElementById('confirmCancel').removeEventListener('click', handleCancel);
  };

  document.getElementById('confirmOk').addEventListener('click', handleConfirm, { once: true });
  document.getElementById('confirmCancel').addEventListener('click', handleCancel, { once: true });
}
