let supabaseClient = null;
const RECOVERY_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

let currentDonor = null;
let currentUser = null;
let isEditingDonation = false;

// Get donor ID from URL
function getDonorIdFromUrl() {
  const params = new URLSearchParams(window.location.search);
  return params.get('id');
}

// Check if this is a read-only view (from donor list table)
function isReadOnlyMode() {
  const params = new URLSearchParams(window.location.search);
  return params.get('readonly') === 'true';
}

// Load donor profile
window.addEventListener('DOMContentLoaded', async () => {
  try {
    // Get fresh Supabase client
    supabaseClient = await getSupabaseClient();

    const donorId = getDonorIdFromUrl();
    if (!donorId) {
      showMessage('No donor specified', 'error');
      return;
    }

    // Check if user is logged in
    const { data: { session } } = await supabaseClient.auth.getSession();
    if (session?.user) {
      currentUser = session.user;
    }

    // Load donor data
    await loadDonorProfile(donorId);
    await loadDonationHistory(donorId);
    setupEventListeners(donorId);
  } catch (err) {
    console.error('Error loading donor profile:', err);
    showMessage('Error loading profile: ' + err.message, 'error');
  }
});

async function loadDonorProfile(donorId) {
  const { data: donor, error } = await supabaseClient
    .from('donors')
    .select('*')
    .eq('id', donorId)
    .single();

  if (error || !donor) {
    showMessage('Donor not found', 'error');
    return;
  }

  currentDonor = donor;
  displayDonorInfo(donor);
  await loadDonorProfilePicture(donor.id);
}

function getAvailabilityInfo(lastDonated) {
  if (!lastDonated) {
    return {
      status: 'unknown',
      label: '',
      daysUntilVisible: null,
    };
  }

  const donatedDate = new Date(lastDonated);
  if (Number.isNaN(donatedDate.getTime())) {
    return {
      status: 'unknown',
      label: '',
      daysUntilVisible: null,
    };
  }

  const diffDays = Math.floor((Date.now() - donatedDate.getTime()) / DAY_MS);

  if (diffDays >= RECOVERY_DAYS) {
    return {
      status: 'available',
      label: '✅ Available',
      daysUntilVisible: 0,
    };
  }

  return {
    status: 'resting',
    label: `⏳ Available in ${RECOVERY_DAYS - diffDays} day${RECOVERY_DAYS - diffDays === 1 ? '' : 's'}`,
    daysUntilVisible: RECOVERY_DAYS - diffDays,
  };
}

async function loadDonorProfilePicture(donorId) {
  try {
    const { data, error } = await supabaseClient
      .from('profile_pictures')
      .select('picture_url')
      .eq('donor_id', donorId)
      .single();

    if (error || !data) {
      return;
    }

    // Create img element with the picture
    const avatarElement = document.getElementById('donorAvatar');
    const img = document.createElement('img');
    img.src = data.picture_url;
    img.style.width = '100%';
    img.style.height = '100%';
    img.style.borderRadius = '50%';
    img.style.objectFit = 'cover';
    avatarElement.textContent = '';
    avatarElement.appendChild(img);
  } catch (err) {
    console.error('Error loading profile picture:', err);
  }
}

function displayDonorInfo(donor) {
  // Avatar
  const initial = (donor.name || 'D').charAt(0).toUpperCase();
  document.getElementById('donorAvatar').textContent = initial;

  // Basic info
  document.getElementById('donorName').textContent = donor.name || 'Unnamed Donor';
  document.getElementById('donorBloodType').textContent = donor.blood_type || '--';

  const location = donor.island && donor.atoll ? `${donor.island}, ${donor.atoll}` : (donor.island || donor.atoll || 'Not provided');
  document.getElementById('donorLocation').textContent = location;

  document.getElementById('donorContact').textContent = donor.contact_no || '--';

  // Check if donor is explicitly marked as unavailable
  let availabilityText = '—';
  if (donor.is_available === false) {
    availabilityText = '⭕ Unavailable';
  } else {
    const availabilityInfo = getAvailabilityInfo(donor.last_donated);
    availabilityText = availabilityInfo.label || '—';
  }
  document.getElementById('availabilityStatus').textContent = availabilityText;
  document.getElementById('joinedDate').textContent = new Date(donor.created_at).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });

  // Last donation date
  const lastDonationEl = document.getElementById('lastDonationDate');
  if (donor.last_donated) {
    lastDonationEl.textContent = new Date(donor.last_donated).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  } else {
    lastDonationEl.textContent = '—';
  }

  // Profile status message
  const statusEl = document.getElementById('profileStatusText');
  if (donor.user_id) {
    if (currentUser && currentUser.id === donor.user_id) {
      statusEl.innerHTML = '<p class="is-own-profile">✓ This is your profile</p>';
    }
  } else {
    statusEl.innerHTML = '<p class="is-not-registered">⚠ Not yet registered</p>';
  }
}

function canViewDonationHistory() {
  // Only allow viewing donation history if user owns this profile
  if (!currentUser || !currentDonor) {
    return false;
  }
  const isOwner = currentUser.id === currentDonor.user_id;
  console.log('canViewDonationHistory:', { currentUserId: currentUser.id, donorUserId: currentDonor.user_id, isOwner });
  return isOwner;
}

async function loadDonationHistory(donorId) {
  const historyContainer = document.getElementById('donationHistory');

  // Always load donation count (for all viewers)
  const { data: donations, error } = await supabaseClient
    .from('donation_history')
    .select('*')
    .eq('donor_id', donorId)
    .order('donation_date', { ascending: false });

  if (error) {
    console.error('Error loading donation history:', error);
    document.getElementById('totalDonations').textContent = '0';
    return;
  }

  // Set total donations count (visible to everyone)
  const donationCount = donations ? donations.length : 0;
  document.getElementById('totalDonations').textContent = donationCount;

  // Only show history details if user owns this profile
  if (!canViewDonationHistory()) {
    historyContainer.innerHTML = '<div class="empty-state">Please sign in to view your personal donation history.</div>';
    return;
  }

  if (!donations || donations.length === 0) {
    historyContainer.innerHTML = '<div class="empty-state">No donation records yet</div>';
    return;
  }

  historyContainer.innerHTML = donations.map(donation => {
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
      <div class="donation-item">
        <div>
          <div class="donation-date">${date.toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'short',
            day: 'numeric'
          })}</div>
          <div class="donation-ago">${daysText}</div>
        </div>
        ${canEditDonationHistory() && !isReadOnlyMode() ? `
          <button class="btn btn-small btn-ghost" onclick="deleteDonation('${donation.id}', '${currentDonor.id}')" style="background: #fecaca; color: #991b1b; padding: 0.4rem 0.8rem;" title="Delete donation record">✕</button>
        ` : ''}
      </div>
    `;
  }).join('');
}

function canEditDonationHistory() {
  return canViewDonationHistory();
}

function setupEventListeners(donorId) {
  const toggleBtn = document.getElementById('toggleEditBtn');
  const editSection = document.getElementById('editDonationSection');

  // Hide edit controls if in read-only mode or if not the profile owner
  if (isReadOnlyMode() || !canEditDonationHistory()) {
    // Ensure edit button and section are hidden for read-only profiles
    toggleBtn.innerHTML = '';
    editSection.style.display = 'none';
    console.log('setupEventListeners: Read-only mode enabled. Edit controls hidden.');
  } else {
    // Show edit button only if can edit AND not in read-only mode
    toggleBtn.innerHTML = '<button type="button" class="btn btn-primary" id="showEditBtn">📅 Update Donation Date</button>';
    document.getElementById('showEditBtn').addEventListener('click', () => {
      isEditingDonation = !isEditingDonation;
      editSection.style.display = isEditingDonation ? 'block' : 'none';

      // Set minimum and maximum dates
      if (isEditingDonation) {
        const donationDateInput = document.getElementById('donationDate');

        // Set maximum date to today
        const today = new Date();
        const year = today.getFullYear();
        const month = String(today.getMonth() + 1).padStart(2, '0');
        const day = String(today.getDate()).padStart(2, '0');
        donationDateInput.max = `${year}-${month}-${day}`;

        // Set minimum date to the current last_donated date
        if (currentDonor.last_donated) {
          donationDateInput.min = currentDonor.last_donated;
        }
      }
    });

    document.getElementById('cancelEditBtn').addEventListener('click', () => {
      isEditingDonation = false;
      editSection.style.display = 'none';
      document.getElementById('addDonationForm').reset();
    });

    document.getElementById('addDonationForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const donationDate = document.getElementById('donationDate').value;
      if (donationDate) {
        await addDonation(donorId, donationDate);
      }
    });
  }
}

async function addDonation(donorId, donationDate) {
  try {
    // Validate that new date is not in the future
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const selectedDate = new Date(donationDate);
    selectedDate.setHours(0, 0, 0, 0);

    if (selectedDate > today) {
      showMessage('Error: Donation date cannot be in the future', 'error');
      return;
    }

    // Validate that new date is not older than the current last_donated date
    if (currentDonor.last_donated) {
      const lastDonatedDate = new Date(currentDonor.last_donated);
      lastDonatedDate.setHours(0, 0, 0, 0);

      if (selectedDate < lastDonatedDate) {
        showMessage('Error: New donation date cannot be earlier than the previous donation date (' + lastDonatedDate.toLocaleDateString() + ')', 'error');
        return;
      }
    }

    // Add entry to donation_history with the new date
    const { data: historyData, error: historyError } = await supabaseClient
      .from('donation_history')
      .insert([{
        donor_id: donorId,
        donation_date: donationDate,
        blood_type: currentDonor.blood_type
      }])
      .select();

    if (historyError) {
      console.error('History insert error:', historyError);
      // Handle duplicate date error (PostgreSQL unique constraint violation)
      if (historyError.code === '23505') {
        showMessage('This donor already has a record for this date', 'error');
      } else {
        showMessage('Error adding donation: ' + historyError.message, 'error');
      }
      return;
    }

    if (!historyData || historyData.length === 0) {
      console.error('No data returned from insert');
      showMessage('Error: Donation record was not created', 'error');
      return;
    }

    // Update last_donated in donors table to the new date
    const { data: updateData, error: updateError } = await supabaseClient
      .from('donors')
      .update({ last_donated: donationDate })
      .eq('id', donorId)
      .select();

    if (updateError) {
      console.error('Update error:', updateError);
      showMessage('Error updating last donation date: ' + updateError.message, 'error');
      return;
    }

    if (!updateData || updateData.length === 0) {
      console.error('No data returned from update');
      showMessage('Error: Donor record was not updated', 'error');
      return;
    }

    showMessage('Donation date updated successfully!', 'success');
    document.getElementById('addDonationForm').reset();
    document.getElementById('editDonationSection').style.display = 'none';
    isEditingDonation = false;

    // Reload after a short delay to ensure database is updated
    setTimeout(async () => {
      await loadDonationHistory(donorId);
      await loadDonorProfile(donorId);
    }, 300);
  } catch (err) {
    console.error('Exception in addDonation:', err);
    showMessage('Error: ' + err.message, 'error');
  }
}

async function deleteDonation(donationId, donorId) {
  showConfirmDialog('Delete Donation', 'Are you sure you want to delete this donation record?', async () => {
    try {
      const { error } = await supabaseClient
        .from('donation_history')
        .delete()
        .eq('id', donationId);

      if (error) {
        showMessage('Error deleting donation: ' + error.message, 'error');
        return;
      }

      // Get the most recent remaining donation date
      const { data: donations } = await supabaseClient
        .from('donation_history')
        .select('donation_date')
        .eq('donor_id', donorId)
        .order('donation_date', { ascending: false })
        .limit(1);

      // Update last_donated to the most recent remaining date, or null if no donations left
      await supabaseClient
        .from('donors')
        .update({ last_donated: donations && donations.length > 0 ? donations[0].donation_date : null })
        .eq('id', donorId);

      showMessage('Donation record deleted successfully!', 'success');
      await loadDonationHistory(donorId);
      await loadDonorProfile(donorId);
    } catch (err) {
      showMessage('Error: ' + err.message, 'error');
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
