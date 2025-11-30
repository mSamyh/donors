let supabaseClientAdmin = null;
let allDonorsData = [];
let selectedDonorIds = new Set();
let activityLog = [];
const RECOVERY_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;
let pendingNotificationCount = 0;

// Check admin authentication
async function checkAdminAuth() {
  try {
    // Get fresh Supabase client
    if (!supabaseClientAdmin) {
      supabaseClientAdmin = await getSupabaseClient();
    }

    // Get fresh session (not just user)
    const { data: { session }, error } = await supabaseClientAdmin.auth.getSession();

    if (error || !session?.user) {
      console.log('No admin session, redirecting to login');
      window.location.href = 'login-admin.html';
      return;
    }

    console.log('✅ Admin authenticated:', session.user.id);
    return true;
  } catch (err) {
    console.error('Auth check error:', err);
    window.location.href = 'login-admin.html';
    return false;
  }
}

// Initialize Dark Mode
function initDarkMode() {
  const isDark = localStorage.getItem('darkMode') === 'true';
  if (isDark) {
    document.body.classList.add('dark-mode');
    const toggle = document.getElementById('darkModeToggle');
    if (toggle) {
      toggle.classList.add('active');
      toggle.setAttribute('aria-checked', 'true');
    }
  }
}

function toggleDarkMode() {
  document.body.classList.toggle('dark-mode');
  const isDark = document.body.classList.contains('dark-mode');
  localStorage.setItem('darkMode', isDark);

  const toggle = document.getElementById('darkModeToggle');
  if (toggle) {
    toggle.classList.toggle('active');
    toggle.setAttribute('aria-checked', isDark);
  }

  showToast(isDark ? 'Dark mode enabled' : 'Light mode enabled', 'success');
}

// Toast Notifications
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

// Format date for display
function formatDate(dateString) {
  if (!dateString) return 'N/A';
  return new Date(dateString).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
}

function getAvailabilityInfo(lastDonated) {
  if (!lastDonated) {
    return {
      status: 'no_history',
      label: '',
      badgeClass: 'chip-muted',
      hidden: false,
      daysUntilVisible: null,
      nextAvailableDate: null,
      canNotify: false,
    };
  }

  const donatedDate = new Date(lastDonated);
  if (Number.isNaN(donatedDate.getTime())) {
    return {
      status: 'no_history',
      label: '',
      badgeClass: 'chip-muted',
      hidden: false,
      daysUntilVisible: null,
      nextAvailableDate: null,
      canNotify: false,
    };
  }

  const now = Date.now();
  const diffDays = Math.floor((now - donatedDate.getTime()) / DAY_MS);

  if (diffDays >= RECOVERY_DAYS) {
    return {
      status: 'available',
      label: '✅ Available',
      badgeClass: 'chip-visible',
      hidden: false,
      daysUntilVisible: 0,
      nextAvailableDate: donatedDate,
      canNotify: true,
    };
  }

  return {
    status: 'resting',
    label: `⏳ Available in ${RECOVERY_DAYS - diffDays}d`,
    badgeClass: 'chip-hidden',
    hidden: true,
    daysUntilVisible: RECOVERY_DAYS - diffDays,
    nextAvailableDate: new Date(donatedDate.getTime() + RECOVERY_DAYS * DAY_MS),
    canNotify: false,
  };
}

// Activity Log
function logActivity(action, description) {
  const timestamp = new Date().toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit'
  });

  activityLog.unshift({ action, description, timestamp });
  if (activityLog.length > 20) activityLog.pop();

  updateActivityLog();

  // Send Telegram notification (non-blocking)
  if (typeof sendTelegramNotification === 'function') {
    sendTelegramNotification(action, description).catch(err => {
      console.error('Telegram notification failed (non-blocking):', err);
    });
  }
}

function updateActivityLog() {
  const container = document.getElementById('activityLog');

  if (activityLog.length === 0) {
    container.innerHTML = '<p class="empty-activity">No recent activity</p>';
    return;
  }

  container.innerHTML = activityLog.map(log => `
    <div class="activity-item">
      <span class="activity-time">${log.timestamp}</span>
      <div>
        <div class="activity-description">${log.action}</div>
        <div style="font-size: 0.75rem; color: #9ca3af; margin-top: 0.25rem;">${log.description}</div>
      </div>
    </div>
  `).join('');
}

// Load and display statistics
async function loadStatistics() {
  try {
    const { data: allDonors, error } = await supabaseClientAdmin
      .from('donors')
      .select('id, created_at', { count: 'exact' });

    if (error) throw error;

    const total = allDonors?.length || 0;
    document.getElementById('totalDonorsCount').textContent = total;

    // Count added today
    const today = new Date().toDateString();
    const addedToday = allDonors?.filter(donor => {
      const donorDate = new Date(donor.created_at).toDateString();
      return donorDate === today;
    }).length || 0;
    document.getElementById('addedTodayCount').textContent = addedToday;

    // For "Updated Today", we'll use a placeholder since the schema doesn't track updates
    // In a real scenario, you'd have an updated_at field
    document.getElementById('recentlyUpdatedCount').textContent = '0';
  } catch (error) {
    console.error('Error loading statistics:', error);
    showToast('Failed to load statistics', 'error');
  }
}

// Load all donors for table
async function loadAllDonors() {
  try {
    const { data, error } = await supabaseClientAdmin
      .from('donors')
      .select('id, name, blood_type, contact_no, created_at, status, last_donated, availability_notified_at')
      .order('created_at', { ascending: false });

    if (error) throw error;

    allDonorsData = data || [];
    renderDonorsTable(allDonorsData);
    const availableDonorsNeedingPing = allDonorsData.filter((donor) => {
      const info = getAvailabilityInfo(donor.last_donated);
      return info.canNotify && !donor.availability_notified_at && donor.last_donated;
    });
    if (availableDonorsNeedingPing.length !== pendingNotificationCount && availableDonorsNeedingPing.length > 0) {
      pendingNotificationCount = availableDonorsNeedingPing.length;
      showToast(`${pendingNotificationCount} donor${pendingNotificationCount > 1 ? 's' : ''} ready to notify`, 'info');
    } else if (availableDonorsNeedingPing.length === 0) {
      pendingNotificationCount = 0;
    }
  } catch (error) {
    console.error('Error loading donors:', error);
    showToast('Failed to load donors', 'error');
  }
}

// Render donors in table
function renderDonorsTable(donors) {
  const tbody = document.querySelector('#donorsTable tbody');

  if (!donors || donors.length === 0) {
    document.getElementById('donorsTableMessage').textContent = 'No donors found';
    document.getElementById('donorsTableMessage').classList.add('show');
    tbody.innerHTML = '';
    return;
  }

  document.getElementById('donorsTableMessage').classList.remove('show');

  tbody.innerHTML = donors.map(donor => {
    const isSelected = selectedDonorIds.has(donor.id);
    const availabilityInfo = getAvailabilityInfo(donor.last_donated);
    const notifyMarkup = availabilityInfo.canNotify
      ? (donor.availability_notified_at
          ? `<div class="visibility-note muted">Notified on ${formatDate(donor.availability_notified_at)}</div>`
          : `<button class="btn btn-small btn-ghost" onclick="notifyDonor('${donor.id}')" aria-label="Notify donor">Notify</button>`)
      : '';

    return `
      <tr>
        <td>
          <input type="checkbox" class="donor-checkbox" value="${donor.id}" ${isSelected ? 'checked' : ''} />
        </td>
        <td>${donor.name || 'N/A'}</td>
        <td><strong>${donor.blood_type || 'N/A'}</strong></td>
        <td>${donor.contact_no || 'N/A'}</td>
        <td>
          <div class="visibility-chip ${availabilityInfo.badgeClass}">
            ${availabilityInfo.label}
          </div>
          <div class="visibility-note">
            ${donor.last_donated ? `Last donated: ${formatDate(donor.last_donated)}` : 'No donation history'}
          </div>
          ${notifyMarkup}
        </td>
        <td>${formatDate(donor.created_at)}</td>
        <td>
          <div class="table-actions" style="gap: 0.25rem; flex-wrap: wrap;">
            ${donor.status === 'pending' ? `
              <button class="btn btn-small" onclick="approveDonor('${donor.id}')" style="background: #10b981; color: white; padding: 0.3rem 0.6rem; font-size: 0.75rem;" aria-label="Approve donor">✓ Approve</button>
              <button class="btn btn-small" onclick="rejectDonor('${donor.id}')" style="background: #ef4444; color: white; padding: 0.3rem 0.6rem; font-size: 0.75rem;" aria-label="Reject donor">✗ Reject</button>
            ` : ''}
            <a href="admin-donor-detail.html?id=${donor.id}" class="btn btn-small btn-ghost" title="View donation history">📋</a>
            <button class="btn btn-small btn-ghost" onclick="editDonor('${donor.id}')" aria-label="Edit donor">✏️</button>
            <button class="btn btn-small btn-ghost" onclick="deleteDonorConfirm('${donor.id}')" aria-label="Delete donor">🗑️</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  // Add checkbox event listeners
  tbody.querySelectorAll('.donor-checkbox').forEach(checkbox => {
    checkbox.addEventListener('change', (e) => {
      const donorId = e.target.value;
      if (e.target.checked) {
        selectedDonorIds.add(donorId);
      } else {
        selectedDonorIds.delete(donorId);
      }
      updateBulkActionsVisibility();
    });
  });
}

// Update bulk actions visibility
function updateBulkActionsVisibility() {
  const bulkActionsDiv = document.getElementById('bulkActions');
  const selectedCountSpan = document.getElementById('selectedCount');
  const selectAllCheckbox = document.getElementById('selectAllCheckbox');

  if (selectedDonorIds.size > 0) {
    bulkActionsDiv.removeAttribute('hidden');
    selectedCountSpan.textContent = `${selectedDonorIds.size} selected`;
  } else {
    bulkActionsDiv.setAttribute('hidden', '');
    selectAllCheckbox.checked = false;
  }
}

// Select/Deselect all
function toggleSelectAll(checked) {
  const checkboxes = document.querySelectorAll('.donor-checkbox');
  selectedDonorIds.clear();

  checkboxes.forEach(checkbox => {
    checkbox.checked = checked;
    if (checked) {
      selectedDonorIds.add(checkbox.value);
    }
  });

  updateBulkActionsVisibility();
}

// Search and sort
function applyTableFilters() {
  const searchTerm = document.getElementById('tableSearch').value.toLowerCase();
  const sortBy = document.getElementById('tableSort').value;

  let filtered = allDonorsData.filter(donor =>
    donor.name?.toLowerCase().includes(searchTerm) ||
    donor.contact_no?.includes(searchTerm) ||
    donor.blood_type?.includes(searchTerm)
  );

  // Sort
  if (sortBy === 'name') {
    filtered.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  } else if (sortBy === 'blood') {
    filtered.sort((a, b) => (a.blood_type || '').localeCompare(b.blood_type || ''));
  } else {
    // recent (default)
    filtered.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }

  renderDonorsTable(filtered);
}

// Add donor
async function addDonor(event) {
  event.preventDefault();

  const name = document.getElementById('donorName').value.trim();
  const bloodType = document.getElementById('donorBloodType').value;
  const mobile = document.getElementById('donorMobile').value.trim();
  const lastDonated = document.getElementById('donorLastDonated').value;
  const atoll = document.getElementById('donorAtoll').value.trim() || null;
  const island = document.getElementById('donorIsland').value.trim() || null;

  // Basic validation
  if (!name || !bloodType || !mobile) {
    showToast('Please fill in all required fields', 'error');
    return;
  }

  // Validate mobile number format (basic check)
  if (!/^\+?[\d\s]{7,}$/.test(mobile)) {
    showToast('Please enter a valid mobile number', 'error');
    return;
  }

  try {
    const { data, error } = await supabaseClientAdmin
      .from('donors')
      .insert([{
        name,
        blood_type: bloodType,
        contact_no: mobile,
        last_donated: lastDonated || null,
        atoll,
        island,
        created_at: new Date().toISOString()
      }])
      .select();

    if (error) throw error;

    // Reset form
    event.target.reset();
    document.getElementById('addDonorMessage').textContent = 'Donor added successfully!';
    document.getElementById('addDonorMessage').classList.add('show', 'success');
    document.getElementById('addDonorMessage').classList.remove('error');

    logActivity('Added donor', `${name} (${bloodType})`);
    showToast('Donor added successfully', 'success');

    // Reload data
    await loadAllDonors();
    await loadStatistics();

    // Clear message after 3 seconds
    setTimeout(() => {
      document.getElementById('addDonorMessage').classList.remove('show');
    }, 3000);
  } catch (error) {
    console.error('Error adding donor:', error);
    document.getElementById('addDonorMessage').textContent = `Error: ${error.message}`;
    document.getElementById('addDonorMessage').classList.add('show', 'error');
    document.getElementById('addDonorMessage').classList.remove('success');
    showToast('Failed to add donor', 'error');
  }
}

// Delete donor confirmation
function deleteDonorConfirm(donorId) {
  const donor = allDonorsData.find(d => d.id === donorId);
  showConfirmDialog(
    'Delete Donor',
    `Are you sure you want to delete ${donor?.name || 'this donor'}?`,
    async () => {
      await deleteDonor(donorId);
    }
  );
}

// Delete donor
async function deleteDonor(donorId) {
  if (!supabaseClientAdmin) {
    showToast('Supabase client not initialized', 'error');
    return;
  }

  try {
    const donor = allDonorsData.find(d => d.id === donorId);

    const { error } = await supabaseClientAdmin
      .from('donors')
      .delete()
      .eq('id', donorId);

    if (error) {
      console.error('Error deleting donor:', error);
      throw error;
    }

    logActivity('Deleted donor', donor?.name || 'Unknown');
    showToast('Donor deleted successfully', 'success');
    await loadAllDonors();
    await loadStatistics();
  } catch (error) {
    console.error('Exception in deleteDonor:', error);
    showToast('Failed to delete donor: ' + error.message, 'error');
  }
}

async function notifyDonor(donorId) {
  const donor = allDonorsData.find(d => d.id === donorId);
  if (!donor) {
    showToast('Donor not found', 'error');
    return;
  }

  showConfirmDialog(
    'Notify Donor',
    `Mark ${donor.name || 'this donor'} as notified? Please remember to contact them via phone or Viber.`,
    async () => {
      try {
        const { error } = await supabaseClientAdmin
          .from('donors')
          .update({ availability_notified_at: new Date().toISOString() })
          .eq('id', donorId);

        if (error) throw error;

        showToast('Marked donor as notified. Reach out via their contact info.', 'success');
        logActivity('Donor notified', donor.name || 'Unnamed donor');
        await loadAllDonors();
      } catch (err) {
        console.error('Error notifying donor:', err);
        showToast('Failed to mark notification', 'error');
      }
    }
  );
}

// Bulk delete
function bulkDeleteConfirm() {
  if (selectedDonorIds.size === 0) {
    showToast('No donors selected', 'info');
    return;
  }

  showConfirmDialog(
    'Delete Multiple Donors',
    `Delete ${selectedDonorIds.size} selected donor(s)? This action cannot be undone.`,
    async () => {
      await bulkDelete();
    }
  );
}

async function bulkDelete() {
  try {
    const donorIds = Array.from(selectedDonorIds);

    const { error } = await supabaseClientAdmin
      .from('donors')
      .delete()
      .in('id', donorIds);

    if (error) throw error;

    logActivity('Bulk delete', `Deleted ${donorIds.length} donors`);
    showToast(`${donorIds.length} donors deleted successfully`, 'success');
    selectedDonorIds.clear();
    updateBulkActionsVisibility();
    await loadAllDonors();
    await loadStatistics();
  } catch (error) {
    console.error('Error bulk deleting donors:', error);
    showToast('Failed to delete donors', 'error');
  }
}

// Edit donor
let editingDonorId = null;

function editDonor(donorId) {
  const donor = allDonorsData.find(d => d.id === donorId);
  if (!donor) {
    showToast('Donor not found', 'error');
    return;
  }

  editingDonorId = donorId;
  document.getElementById('editDonorName').value = donor.name || '';
  document.getElementById('editDonorBloodType').value = donor.blood_type || '';
  document.getElementById('editDonorMobile').value = donor.contact_no || '';
  document.getElementById('editDonorLastDonated').value = donor.last_donated || '';
  document.getElementById('editAtoll').value = donor.atoll || '';
  document.getElementById('editIsland').value = donor.island || '';

  const editDialog = document.getElementById('editDialog');
  editDialog.classList.add('active');
  editDialog.removeAttribute('hidden');
}

async function saveEditedDonor(event) {
  event.preventDefault();

  if (!supabaseClientAdmin) {
    showToast('Supabase client not initialized', 'error');
    return;
  }

  if (!editingDonorId) {
    showToast('No donor selected for editing', 'error');
    return;
  }

  const name = document.getElementById('editDonorName').value.trim();
  const bloodType = document.getElementById('editDonorBloodType').value;
  const mobile = document.getElementById('editDonorMobile').value.trim();
  const lastDonated = document.getElementById('editDonorLastDonated').value;
  const atoll = document.getElementById('editAtoll').value.trim() || null;
  const island = document.getElementById('editIsland').value.trim() || null;

  // Validation
  if (!name || !bloodType || !mobile) {
    showToast('Please fill in all required fields', 'error');
    return;
  }

  if (!/^\+?[\d\s]{7,}$/.test(mobile)) {
    showToast('Please enter a valid mobile number', 'error');
    return;
  }

  try {
    const { error } = await supabaseClientAdmin
      .from('donors')
      .update({
        name,
        blood_type: bloodType,
        contact_no: mobile,
        last_donated: lastDonated || null,
        atoll,
        island
      })
      .eq('id', editingDonorId);

    if (error) {
      console.error('Error updating donor:', error);
      throw error;
    }

    logActivity('Updated donor', `${name} (${bloodType})`);
    showToast('Donor updated successfully', 'success');
    closeEditDialog();
    await loadAllDonors();
    await loadStatistics();
  } catch (error) {
    console.error('Exception in saveEditedDonor:', error);
    showToast('Failed to update donor: ' + error.message, 'error');
  }
}

function closeEditDialog() {
  const editDialog = document.getElementById('editDialog');
  editDialog.classList.remove('active');
  editDialog.setAttribute('hidden', '');
  document.getElementById('editDonorForm').reset();
  editingDonorId = null;
}

// Confirmation Dialog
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

// CSV Export
function exportCSV() {
  if (allDonorsData.length === 0) {
    showToast('No donors to export', 'info');
    return;
  }

  const headers = ['ID', 'Name', 'Blood Type', 'Mobile', 'Added Date'];
  const rows = allDonorsData.map(donor => [
    donor.id,
    donor.name || '',
    donor.blood_type || '',
    donor.contact_no || '',
    formatDate(donor.created_at)
  ]);

  const csv = [headers, ...rows]
    .map(row => row.map(cell => `"${cell}"`).join(','))
    .join('\n');

  const blob = new Blob([csv], { type: 'text/csv' });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `blood-donors-${new Date().toISOString().split('T')[0]}.csv`;
  a.click();
  window.URL.revokeObjectURL(url);

  logActivity('Exported CSV', `Exported ${allDonorsData.length} donors`);
  showToast('CSV exported successfully', 'success');
}

// CSV Import
function triggerImport() {
  document.getElementById('importFile').click();
}

async function handleFileImport(event) {
  const file = event.target.files[0];
  if (!file) return;

  try {
    const text = await file.text();
    const lines = text.split('\n').filter(line => line.trim());

    if (lines.length < 2) {
      showToast('CSV file must contain headers and at least one row', 'error');
      return;
    }

    const headers = lines[0].split(',').map(h => h.trim().toLowerCase());
    const requiredFields = ['name', 'blood type', 'mobile'];
    const hasRequiredFields = requiredFields.every(field =>
      headers.some(h => h.includes(field.replace(' ', '')))
    );

    if (!hasRequiredFields) {
      showToast('CSV must contain Name, Blood Type, and Mobile columns', 'error');
      return;
    }

    // Parse data
    const donors = [];
    for (let i = 1; i < lines.length; i++) {
      const values = lines[i].split(',').map(v => v.trim().replace(/^"|"$/g, ''));
      if (values.length < 3 || !values[0]) continue;

      donors.push({
        name: values[0],
        blood_type: values[1],
        contact_no: values[2],
        created_at: new Date().toISOString()
      });
    }

    if (donors.length === 0) {
      showToast('No valid donors found in CSV', 'error');
      return;
    }

    // Insert donors
    const { error } = await supabaseClientAdmin
      .from('donors')
      .insert(donors);

    if (error) throw error;

    logActivity('Imported CSV', `Imported ${donors.length} donors`);
    showToast(`${donors.length} donors imported successfully`, 'success');
    await loadAllDonors();
    await loadStatistics();
  } catch (error) {
    console.error('Error importing CSV:', error);
    showToast(`Import failed: ${error.message}`, 'error');
  } finally {
    event.target.value = '';
  }
}

// Refresh data
async function refreshData() {
  showToast('Refreshing data...', 'info');
  await loadAllDonors();
  await loadStatistics();
  logActivity('Refreshed data', 'Manual refresh');
}

// Clear selection
function clearSelection() {
  selectedDonorIds.clear();
  document.getElementById('selectAllCheckbox').checked = false;
  renderDonorsTable(allDonorsData);
  updateBulkActionsVisibility();
}

// Initialize
window.addEventListener('DOMContentLoaded', async () => {
  // Check if user is authenticated
  await checkAdminAuth();

  initDarkMode();

  // Dark mode toggle
  const darkToggle = document.getElementById('darkModeToggle');
  if (darkToggle) {
    darkToggle.addEventListener('click', toggleDarkMode);
  }

  // Logout
  document.getElementById('logoutBtn').addEventListener('click', (e) => {
    e.preventDefault();
    showConfirmDialog('Logout', 'Are you sure you want to logout?', async () => {
      try {
        await supabaseClientAdmin.auth.signOut();
        showToast('Logged out successfully', 'success');
        setTimeout(() => {
          window.location.href = 'login-admin.html';
        }, 500);
      } catch (error) {
        showToast('Error logging out: ' + error.message, 'error');
      }
    });
  });

  // Add donor form
  document.getElementById('addDonorForm').addEventListener('submit', addDonor);

  // Table controls
  document.getElementById('tableSearch').addEventListener('input', applyTableFilters);
  document.getElementById('tableSort').addEventListener('change', applyTableFilters);

  // Select all checkbox
  document.getElementById('selectAllCheckbox').addEventListener('change', (e) => {
    toggleSelectAll(e.target.checked);
  });

  // Bulk actions
  document.getElementById('bulkDeleteBtn').addEventListener('click', bulkDeleteConfirm);
  document.getElementById('clearSelectionBtn').addEventListener('click', clearSelection);

  // Admin actions
  document.getElementById('exportBtn').addEventListener('click', exportCSV);
  document.getElementById('importBtn').addEventListener('click', triggerImport);
  document.getElementById('importFile').addEventListener('change', handleFileImport);
  document.getElementById('refreshBtn').addEventListener('click', refreshData);

  // Edit dialog
  document.getElementById('editDonorForm').addEventListener('submit', saveEditedDonor);
  document.getElementById('editCancel').addEventListener('click', closeEditDialog);

  // Modal handlers for Add Donor
  const addDonorBtn = document.getElementById('addDonorBtn');
  if (addDonorBtn) {
    addDonorBtn.addEventListener('click', () => {
      document.getElementById('addDonorModal').classList.add('active');
    });
  }

  const closeAddDonorBtn = document.getElementById('closeAddDonorModal');
  if (closeAddDonorBtn) {
    closeAddDonorBtn.addEventListener('click', () => {
      document.getElementById('addDonorModal').classList.remove('active');
    });
  }

  // Modal handlers for Add Admin Account
  const addAdminAccountBtn = document.getElementById('addAdminAccountBtn');
  if (addAdminAccountBtn) {
    addAdminAccountBtn.addEventListener('click', () => {
      document.getElementById('addAdminModal').classList.add('active');
    });
  }

  const closeAddAdminBtn = document.getElementById('closeAddAdminModal');
  if (closeAddAdminBtn) {
    closeAddAdminBtn.addEventListener('click', () => {
      document.getElementById('addAdminModal').classList.remove('active');
    });
  }

  // Handle Add Admin Form
  const addAdminForm = document.getElementById('addAdminForm');
  if (addAdminForm) {
    addAdminForm.addEventListener('submit', async (e) => {
      e.preventDefault();

      const email = document.getElementById('adminEmail').value.trim();
      const password = document.getElementById('adminPassword').value;
      const name = document.getElementById('adminName').value.trim();

      if (password.length < 6) {
        showMessage('Password must be at least 6 characters', 'error');
        return;
      }

      try {
        const { data: authData, error: authError } = await supabaseClientAdmin.auth.signUp({
          email: email,
          password: password
        });

        if (authError) {
          showMessage('Error creating admin: ' + authError.message, 'error');
          return;
        }

        if (!authData.user) {
          showMessage('Failed to create admin account', 'error');
          return;
        }

        const { error: adminError } = await supabaseClientAdmin
          .from('admins')
          .insert([
            {
              user_id: authData.user.id,
              name: name,
              email: email
            }
          ]);

        if (adminError) {
          showMessage('Error creating admin: ' + adminError.message, 'error');
          return;
        }

        showMessage('Admin account created successfully!', 'success');
        document.getElementById('addAdminModal').classList.remove('active');
        addAdminForm.reset();
      } catch (err) {
        showMessage('Error: ' + err.message, 'error');
      }
    });
  }

  // Load initial data
  loadAllDonors();
  loadStatistics();
  logActivity('Admin session started', 'Logged in to dashboard');
});

// Approve donor
async function approveDonor(donorId) {
  if (!supabaseClientAdmin) {
    showToast('Supabase client not initialized', 'error');
    return;
  }

  const donor = allDonorsData.find(d => d.id === donorId);
  if (!donor) {
    showToast('Donor not found', 'error');
    return;
  }

  showConfirmDialog(
    'Approve Donor',
    `Are you sure you want to approve ${donor.name} as a blood donor?`,
    async () => {
      try {
        const { error } = await supabaseClientAdmin
          .from('donors')
          .update({ status: 'approved' })
          .eq('id', donorId);

        if (error) {
          console.error('Error approving donor:', error);
          showToast('Error approving donor: ' + error.message, 'error');
          return;
        }

        showToast(`${donor.name} has been approved!`, 'success');
        logActivity('Donor approved', `${donor.name} (${donor.blood_type})`);
        await loadAllDonors();
        await loadStatistics();
      } catch (err) {
        console.error('Exception in approveDonor:', err);
        showToast('Error: ' + err.message, 'error');
      }
    }
  );
}

// Reject donor
async function rejectDonor(donorId) {
  if (!supabaseClientAdmin) {
    showToast('Supabase client not initialized', 'error');
    return;
  }

  const donor = allDonorsData.find(d => d.id === donorId);
  if (!donor) {
    showToast('Donor not found', 'error');
    return;
  }

  showConfirmDialog(
    'Reject Donor',
    `Are you sure you want to reject ${donor.name} as a blood donor?`,
    async () => {
      try {
        const { error } = await supabaseClientAdmin
          .from('donors')
          .update({ status: 'rejected' })
          .eq('id', donorId);

        if (error) {
          console.error('Error rejecting donor:', error);
          showToast('Error rejecting donor: ' + error.message, 'error');
          return;
        }

        showToast(`${donor.name} has been rejected!`, 'success');
        logActivity('Donor rejected', `${donor.name} (${donor.blood_type})`);
        await loadAllDonors();
        await loadStatistics();
      } catch (err) {
        console.error('Exception in rejectDonor:', err);
        showToast('Error: ' + err.message, 'error');
      }
    }
  );
}
