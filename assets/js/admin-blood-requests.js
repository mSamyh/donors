let supabaseClient = null;

let allRequests = [];
let filteredRequests = [];
let currentFilters = {
  status: '',
  urgency: '',
  bloodType: ''
};

// Load requests on page load
window.addEventListener('DOMContentLoaded', async () => {
  try {
    // Get fresh Supabase client
    supabaseClient = await getSupabaseClient();

    // Check admin authentication
    const { data: { session }, error } = await supabaseClient.auth.getSession();
    if (error || !session?.user) {
      window.location.href = 'login-admin.html';
      return;
    }

    await loadAllRequests();
    updateStatistics();
    setupLogout();
  } catch (err) {
    console.error('Error loading requests:', err);
    showMessage('Error loading requests: ' + err.message, 'error');
  }
});

// Load all blood requests
async function loadAllRequests() {
  try {
    const { data: requests, error } = await supabaseClient
      .from('blood_requests')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      throw error;
    }

    allRequests = requests || [];
    filteredRequests = [...allRequests];
    renderRequests();
  } catch (err) {
    console.error('Error fetching requests:', err);
    showMessage('Error loading requests', 'error');
  }
}

// Update statistics
function updateStatistics() {
  const total = allRequests.length;
  const open = allRequests.filter(r => r.status === 'open').length;
  const fulfilled = allRequests.filter(r => r.status === 'fulfilled').length;
  const cancelled = allRequests.filter(r => r.status === 'cancelled').length;

  document.getElementById('totalRequests').textContent = total;
  document.getElementById('openRequests').textContent = open;
  document.getElementById('fulfilledRequests').textContent = fulfilled;
  document.getElementById('cancelledRequests').textContent = cancelled;
}

// Apply filters
function applyFilters() {
  currentFilters.status = document.getElementById('statusFilter').value;
  currentFilters.urgency = document.getElementById('urgencyFilter').value;
  currentFilters.bloodType = document.getElementById('bloodTypeFilter').value;

  filteredRequests = allRequests.filter(req => {
    let match = true;

    if (currentFilters.status && req.status !== currentFilters.status) {
      match = false;
    }

    if (currentFilters.urgency && req.urgency_level !== currentFilters.urgency) {
      match = false;
    }

    if (currentFilters.bloodType && req.blood_type !== currentFilters.bloodType) {
      match = false;
    }

    return match;
  });

  renderRequests();
}

// Render requests table
function renderRequests() {
  const tbody = document.getElementById('requestsTableBody');

  if (filteredRequests.length === 0) {
    tbody.innerHTML = '<tr><td colspan="10" class="loading">No requests found</td></tr>';
    return;
  }

  tbody.innerHTML = filteredRequests.map(request => {
    const createdDate = new Date(request.created_at);
    const formattedDate = createdDate.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });

    return `
      <tr>
        <td><strong>${request.blood_type}</strong></td>
        <td>${request.units_needed}</td>
        <td><span class="urgency-badge ${request.urgency_level}">${request.urgency_label}</span></td>
        <td>${request.hospital_name || '-'}</td>
        <td>${request.location || '-'}</td>
        <td>${request.requester_name}</td>
        <td>${request.requester_contact}</td>
        <td><span class="status-badge ${request.status}">${request.status}</span></td>
        <td>${formattedDate}</td>
        <td>
          <div class="action-buttons">
            <button onclick="viewRequestDetails('${request.id}')" class="btn-small btn-view" title="View details">👁️ View</button>
            ${request.status === 'open' ? `
              <button onclick="closeRequest('${request.id}')" class="btn-small btn-close" title="Close request">✓ Close</button>
            ` : ''}
            <button onclick="deleteRequest('${request.id}')" class="btn-small btn-delete" title="Delete request">🗑️ Delete</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

// View request details
function viewRequestDetails(requestId) {
  const request = allRequests.find(r => r.id === requestId);
  if (!request) {
    showMessage('Request not found', 'error');
    return;
  }

  const modal = document.createElement('div');
  modal.className = 'modal';
  modal.id = 'requestDetailsModal';
  modal.innerHTML = `
    <div class="modal-content" style="max-width: 600px;">
      <div class="modal-header">
        <h2>Blood Request Details</h2>
        <button onclick="closeModal('requestDetailsModal')" class="modal-close">×</button>
      </div>
      <div style="padding: 1.5rem;">
        <div style="display: grid; gap: 1rem;">
          <div>
            <strong>Blood Type:</strong> ${request.blood_type}
          </div>
          <div>
            <strong>Units Needed:</strong> ${request.units_needed}
          </div>
          <div>
            <strong>Urgency Level:</strong> <span class="urgency-badge ${request.urgency_level}">${request.urgency_label}</span>
          </div>
          <div>
            <strong>Hospital:</strong> ${request.hospital_name || '-'}
          </div>
          <div>
            <strong>Location:</strong> ${request.location || '-'}
          </div>
          <div>
            <strong>Requester Name:</strong> ${request.requester_name}
          </div>
          <div>
            <strong>Contact Number:</strong> ${request.requester_contact}
          </div>
          ${request.requester_email ? `
            <div>
              <strong>Email:</strong> ${request.requester_email}
            </div>
          ` : ''}
          <div>
            <strong>Reason:</strong>
            <p style="margin: 0.5rem 0 0 0; white-space: pre-wrap;">${request.reason}</p>
          </div>
          ${request.notes ? `
            <div>
              <strong>Notes:</strong>
              <p style="margin: 0.5rem 0 0 0; white-space: pre-wrap;">${request.notes}</p>
            </div>
          ` : ''}
          <div>
            <strong>Status:</strong> <span class="status-badge ${request.status}">${request.status}</span>
          </div>
          <div>
            <strong>Created:</strong> ${new Date(request.created_at).toLocaleString()}
          </div>
        </div>

        <div style="margin-top: 2rem; border-top: 1px solid #e5e7eb; padding-top: 1rem;">
          <h3 style="margin: 0 0 1rem 0;">Donor Responses</h3>
          <div id="responsesContainer"></div>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(modal);
  modal.style.display = 'flex';

  // Load and display responses
  loadRequestResponses(requestId);
}

// Load responses for a request
async function loadRequestResponses(requestId) {
  try {
    const { data: responses, error } = await supabaseClient
      .from('donor_responses')
      .select('*')
      .eq('request_id', requestId)
      .order('responded_at', { ascending: false });

    if (error) {
      throw error;
    }

    const container = document.getElementById('responsesContainer');
    if (!responses || responses.length === 0) {
      container.innerHTML = '<p style="color: #999; text-align: center;">No responses yet</p>';
      return;
    }

    container.innerHTML = responses.map(resp => `
      <div style="padding: 1rem; border: 1px solid #e5e7eb; border-radius: 0.5rem; margin-bottom: 0.75rem;">
        <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 0.5rem;">
          <div>
            <strong>${resp.donor_name}</strong>
            <p style="margin: 0.25rem 0 0 0; font-size: 0.9rem; color: #666;">${resp.blood_type}</p>
          </div>
          <span class="response-status ${resp.response_status}">${resp.response_status}</span>
        </div>
        <p style="margin: 0.5rem 0 0 0; font-size: 0.9rem;">📞 ${resp.donor_contact}</p>
        ${resp.response_message ? `
          <p style="margin: 0.5rem 0 0 0; font-size: 0.85rem; color: #666; font-style: italic;">"${resp.response_message}"</p>
        ` : ''}
      </div>
    `).join('');
  } catch (err) {
    console.error('Error loading responses:', err);
    document.getElementById('responsesContainer').innerHTML = '<p style="color: red;">Error loading responses</p>';
  }
}

// Close request (mark as fulfilled)
async function closeRequest(requestId) {
  const confirmed = await PopupManager.actionConfirm({
    title: '✓ Mark as Fulfilled',
    message: 'Mark this blood request as fulfilled?',
    actionText: 'Mark Fulfilled',
    icon: '✓'
  });
  if (!confirmed) {
    return;
  }

  try {
    // Call the fulfill-blood-request Edge Function
    const { data: { session } } = await supabaseClient.auth.getSession();
    const response = await fetch('/.netlify/functions/fulfill-blood-request', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${session?.access_token}`
      },
      body: JSON.stringify({
        request_id: requestId
      })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Failed to fulfill request');
    }

    showMessage(`Request marked as fulfilled. ${data.donors_notified} donor${data.donors_notified !== 1 ? 's' : ''} notified.`, 'success');
    await loadAllRequests();
    updateStatistics();
  } catch (err) {
    console.error('Error closing request:', err);
    showMessage('Error closing request: ' + err.message, 'error');
  }
}

// Delete request
async function deleteRequest(requestId) {
  const confirmed = await PopupManager.deleteConfirm({
    itemName: 'blood request',
    message: 'This blood request will be permanently deleted. All associated donor responses will also be removed. This action cannot be undone.'
  });
  if (!confirmed) {
    return;
  }

  try {
    // First delete all responses associated with this request
    const { error: responsesError } = await supabaseClient
      .from('donor_responses')
      .delete()
      .eq('request_id', requestId);

    if (responsesError) {
      throw responsesError;
    }

    // Then delete the request
    const { error: requestError } = await supabaseClient
      .from('blood_requests')
      .delete()
      .eq('id', requestId);

    if (requestError) {
      throw requestError;
    }

    showMessage('Blood request deleted successfully', 'success');
    await loadAllRequests();
    updateStatistics();
  } catch (err) {
    console.error('Error deleting request:', err);
    showMessage('Error deleting request: ' + err.message, 'error');
  }
}

// Close modal
function closeModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) {
    modal.remove();
  }
}

// Setup logout button
function setupLogout() {
  const logoutBtn = document.getElementById('logoutHeaderBtn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      await supabaseClient.auth.signOut();
      window.location.href = 'login-admin.html';
    });
  }
}

// Show message
function showMessage(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  toast.className = `toast toast-${type} toast-show`;
  toast.textContent = message;
  container.appendChild(toast);

  setTimeout(() => {
    toast.remove();
  }, 5000);
}
