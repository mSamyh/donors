let supabaseClient = null;

let currentDonor = null;

// Get donor ID from URL
function getDonorIdFromUrl() {
  const params = new URLSearchParams(window.location.search);
  return params.get('id');
}

// Load donor details
window.addEventListener('DOMContentLoaded', async () => {
  try {
    // Get fresh Supabase client
    supabaseClient = await getSupabaseClient();

    const donorId = getDonorIdFromUrl();
    if (!donorId) {
      showMessage('No donor specified', 'error');
      return;
    }

    await loadDonorDetails(donorId);
    await loadDonationHistory(donorId);
    setupEventListeners(donorId);
  } catch (err) {
    showMessage('Error loading donor details: ' + err.message, 'error');
  }
});

async function loadDonorDetails(donorId) {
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
}

function displayDonorInfo(donor) {
  // Avatar
  const initial = (donor.name || 'D').charAt(0).toUpperCase();
  document.getElementById('detailAvatar').textContent = initial;

  // Basic info
  document.getElementById('detailName').textContent = donor.name || 'Unnamed Donor';
  document.getElementById('detailBloodType').textContent = donor.blood_type || '--';
  document.getElementById('detailMobile').textContent = donor.contact_no || '--';

  // Status
  const statusEl = document.getElementById('detailStatus');
  if (donor.status === 'pending') {
    statusEl.innerHTML = '⏳ Pending Approval';
  } else if (donor.status === 'approved') {
    statusEl.innerHTML = '✅ Approved';
  } else if (donor.status === 'rejected') {
    statusEl.innerHTML = '❌ Rejected';
  } else {
    statusEl.innerHTML = '--';
  }

  // Location
  const location = donor.island && donor.atoll ? `${donor.island}, ${donor.atoll}` : (donor.island || donor.atoll || 'N/A');
  document.getElementById('detailLocation').textContent = location;

  // Last donation
  if (donor.last_donated) {
    document.getElementById('detailLastDonation').textContent = new Date(donor.last_donated).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  }
}

async function loadDonationHistory(donorId) {
  const { data: donations, error } = await supabaseClient
    .from('donation_history')
    .select('*')
    .eq('donor_id', donorId)
    .order('donation_date', { ascending: false });

  if (error) {
    console.error('Error loading donation history:', error);
    return;
  }

  const historyContainer = document.getElementById('donationHistory');

  if (!donations || donations.length === 0) {
    historyContainer.innerHTML = '<div class="empty-state">No donation records yet</div>';
    document.getElementById('detailTotalDonations').textContent = '0';
    return;
  }

  document.getElementById('detailTotalDonations').textContent = donations.length;

  historyContainer.innerHTML = donations.map(donation => {
    const date = new Date(donation.donation_date);
    return `
      <div class="donation-item">
        <div class="donation-date">${date.toLocaleDateString('en-US', {
          year: 'numeric',
          month: 'short',
          day: 'numeric'
        })}</div>
        <button class="btn btn-danger" onclick="deleteDonation('${donation.id}', '${currentDonor.id}')" style="padding: 0.5rem 0.75rem; font-size: 0.85rem;">Delete</button>
      </div>
    `;
  }).join('');
}

function setupEventListeners(donorId) {
  document.getElementById('addDonationForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const donationDate = document.getElementById('donationDate').value;
    if (donationDate) {
      await addDonation(donorId, donationDate);
    }
  });

  document.getElementById('cancelBtn').addEventListener('click', () => {
    document.getElementById('addDonationForm').reset();
  });
}

async function addDonation(donorId, donationDate) {
  if (!supabaseClient) {
    showMessage('Supabase client not initialized', 'error');
    return;
  }

  if (!currentDonor) {
    showMessage('Donor data not loaded', 'error');
    return;
  }

  try {
    const { error } = await supabaseClient
      .from('donation_history')
      .insert([{
        donor_id: donorId,
        donation_date: donationDate,
        blood_type: currentDonor.blood_type
      }]);

    if (error) {
      // If it's a duplicate, show a friendly message
      if (error.code === '23505') {
        console.error('Duplicate donation record:', error);
        showMessage('This donor already has a record for this date', 'error');
      } else {
        console.error('Error adding donation:', error);
        showMessage('Error adding donation: ' + error.message, 'error');
      }
      return;
    }

    // Get the most recent donation date from history
    const { data: donations, error: fetchError } = await supabaseClient
      .from('donation_history')
      .select('donation_date')
      .eq('donor_id', donorId)
      .order('donation_date', { ascending: false })
      .limit(1);

    if (fetchError) {
      console.error('Error fetching donations:', fetchError);
    }

    // Update last_donated to the most recent date
    if (donations && donations.length > 0) {
      const { error: updateError } = await supabaseClient
        .from('donors')
        .update({ last_donated: donations[0].donation_date })
        .eq('id', donorId);

      if (updateError) {
        console.error('Error updating last_donated:', updateError);
      }
    }

    showMessage('Donation record added successfully!', 'success');
    document.getElementById('addDonationForm').reset();
    await loadDonationHistory(donorId);
    await loadDonorDetails(donorId);
  } catch (err) {
    console.error('Exception in addDonation:', err);
    showMessage('Error: ' + err.message, 'error');
  }
}

async function deleteDonation(donationId, donorId) {
  if (!supabaseClient) {
    showMessage('Supabase client not initialized', 'error');
    return;
  }

  if (!confirm('Are you sure you want to delete this donation record?')) {
    return;
  }

  try {
    const { error } = await supabaseClient
      .from('donation_history')
      .delete()
      .eq('id', donationId);

    if (error) {
      console.error('Error deleting donation:', error);
      showMessage('Error deleting donation: ' + error.message, 'error');
      return;
    }

    // Get the most recent remaining donation date
    const { data: donations, error: fetchError } = await supabaseClient
      .from('donation_history')
      .select('donation_date')
      .eq('donor_id', donorId)
      .order('donation_date', { ascending: false })
      .limit(1);

    if (fetchError) {
      console.error('Error fetching remaining donations:', fetchError);
    }

    // Update last_donated to the most recent remaining date, or null if no donations left
    const { error: updateError } = await supabaseClient
      .from('donors')
      .update({ last_donated: donations && donations.length > 0 ? donations[0].donation_date : null })
      .eq('id', donorId);

    if (updateError) {
      console.error('Error updating last_donated:', updateError);
    }

    showMessage('Donation record deleted successfully!', 'success');
    await loadDonationHistory(donorId);
    await loadDonorDetails(donorId);
  } catch (err) {
    console.error('Exception in deleteDonation:', err);
    showMessage('Error: ' + err.message, 'error');
  }
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.textContent = message;
  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('toast-show');
  }, 10);

  setTimeout(() => {
    toast.classList.remove('toast-show');
    setTimeout(() => toast.remove(), 300);
  }, 3000);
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
