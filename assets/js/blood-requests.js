let supabaseClient = null;

let allRequests = [];
let currentFilter = 'all';
let currentUser = null;

// Wait for Supabase client to be ready
function waitForSupabaseClient() {
  return new Promise((resolve) => {
    if (window.supabaseClient) {
      supabaseClient = window.supabaseClient;
      console.log('✅ Supabase client ready');
      resolve();
    } else {
      console.log('⏳ Waiting for Supabase client...');
      let attempts = 0;
      const checkInterval = setInterval(() => {
        attempts++;
        if (window.supabaseClient) {
          supabaseClient = window.supabaseClient;
          console.log('✅ Supabase client ready');
          clearInterval(checkInterval);
          resolve();
        } else if (attempts > 50) { // 5 seconds timeout
          console.error('❌ Supabase client failed to load');
          clearInterval(checkInterval);
          resolve(); // Resolve anyway to continue
        }
      }, 100);
    }
  });
}

// Get current user
async function getCurrentUser() {
  try {
    if (!supabaseClient) {
      console.error('Supabase client not initialized');
      return null;
    }
    const { data: { user } } = await supabaseClient.auth.getUser();
    console.log('👤 Current user:', user?.email);
    return user;
  } catch (err) {
    console.error('Error getting user:', err);
    return null;
  }
}

// Load requests on page load
window.addEventListener('DOMContentLoaded', async () => {
  try {
    console.log('📄 Page loaded, initializing...');
    await waitForSupabaseClient();
    currentUser = await getCurrentUser();
    await loadBloodRequests();
    setupFilterButtons();
    console.log('✅ All initialized');
  } catch (err) {
    console.error('Error loading requests:', err);
    showMessage('Error loading requests: ' + err.message, 'error');
  }
});

async function loadBloodRequests() {
  try {
    const { data: requests, error } = await supabaseClient
      .from('blood_requests')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      throw error;
    }

    allRequests = requests || [];

    // Debug logging
    console.log('📋 BLOOD REQUESTS LOADED:', {
      totalRequests: allRequests.length,
      currentUser: currentUser?.email,
      currentUserId: currentUser?.id
    });

    console.log('📝 REQUEST DETAILS:', allRequests.map(r => ({
      blood_type: r.blood_type,
      requester_user_id: r.requester_user_id,
      requester_name: r.requester_name,
      status: r.status,
      isOwner: currentUser && r.requester_user_id === currentUser.id
    })));

    renderRequests();
  } catch (err) {
    console.error('Error fetching requests:', err);
    showMessage('Error loading requests', 'error');
  }
}

function renderRequests() {
  const container = document.getElementById('requestsList');

  // Filter requests based on current filter
  const filtered = currentFilter === 'all'
    ? allRequests
    : allRequests.filter(req => req.status === currentFilter);

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">📋</div>
        <div class="empty-state-text">No ${currentFilter === 'all' ? '' : currentFilter} blood requests at the moment.</div>
        <a href="blood-request.html" class="btn-new-request">Post a Request</a>
      </div>
    `;
    return;
  }

  // Load notifications for poster's own requests
  loadRequestNotifications(filtered);

  container.innerHTML = filtered.map(request => {
    const createdDate = new Date(request.created_at);
    const now = new Date();
    const hoursAgo = Math.floor((now - createdDate) / (1000 * 60 * 60));
    let timeText = '';

    if (hoursAgo === 0) {
      timeText = 'Just now';
    } else if (hoursAgo === 1) {
      timeText = '1 hour ago';
    } else if (hoursAgo < 24) {
      timeText = `${hoursAgo} hours ago`;
    } else {
      const daysAgo = Math.floor(hoursAgo / 24);
      timeText = `${daysAgo} day${daysAgo > 1 ? 's' : ''} ago`;
    }

    // Format exact time in Maldivian timezone (GMT+5)
    // Create date in UTC, then add 5 hours for Maldivian time
    const utcDate = new Date(createdDate.getTime());
    const maldivianDate = new Date(utcDate.getTime() + (5 * 60 * 60 * 1000));
    
    const formatter = new Intl.DateTimeFormat('en-US', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    });
    const exactTime = formatter.format(maldivianDate) + ' (Maldives)';

    const isOwner = currentUser && request.requester_user_id === currentUser.id;
    const canEdit = isOwner && request.status === 'open';
    const canFulfill = isOwner && request.status === 'open';
    const isFulfilled = request.status === 'fulfilled';

    // Debug logging for every request
    console.log(`🔍 [${request.blood_type}] isOwner=${isOwner}, status='${request.status}', statusCheck=${request.status === 'open'}, canFulfill=${canFulfill}`, {
      requester_user_id: request.requester_user_id,
      currentUser_id: currentUser?.id,
      match: request.requester_user_id === currentUser?.id,
      request_status_value: request.status,
      request_status_type: typeof request.status
    });

    return `
      <div class="request-card">
        <div class="request-header">
          <div>
            <h3 class="request-title">${request.blood_type} - ${request.units_needed} unit${request.units_needed > 1 ? 's' : ''}</h3>
            <p style="font-size: 0.85rem; color: #666; margin: 0.25rem 0 0 0;">${request.hospital_name} • ${request.location}</p>
          </div>
          <span class="urgency-badge ${request.urgency_level}">${request.urgency_label}</span>
        </div>

        <div class="request-details">
          <div class="detail">
            <div class="detail-label">Requester</div>
            <div class="detail-value">${request.requester_name}</div>
          </div>
          <div class="detail">
            <div class="detail-label">Contact</div>
            <div class="detail-value">${request.requester_contact}</div>
          </div>
          ${request.requester_email ? `
            <div class="detail">
              <div class="detail-label">Email</div>
              <div class="detail-value">${request.requester_email}</div>
            </div>
          ` : ''}
        </div>

        <div class="request-reason">
          <div class="reason-label">Reason:</div>
          <div class="reason-text">${request.reason}</div>
        </div>

        ${request.notes ? `
          <div class="request-reason">
            <div class="reason-label">Notes:</div>
            <div class="reason-text">${request.notes}</div>
          </div>
        ` : ''}

        <div class="request-footer">
          <div style="display: flex; align-items: center; gap: 1rem;">
            <div class="request-time" title="${exactTime}">${timeText}</div>
            <span class="request-status ${request.status}">
              ${isFulfilled ? `✅ Fulfilled${request.fulfilled_at ? ` (${new Date(request.fulfilled_at).toLocaleDateString()})` : ''}` : request.status.charAt(0).toUpperCase() + request.status.slice(1)}
            </span>
          </div>
          ${isOwner ? `
            <div style="display: flex; gap: 0.5rem; flex-wrap: wrap; align-items: center;">
              ${canEdit ? `
                <button onclick="editRequest('${request.id}')" class="btn-action btn-edit" title="Edit request">✏️ Edit</button>
                <button onclick="deleteRequest('${request.id}')" class="btn-action btn-delete" title="Delete request">🗑️ Delete</button>
              ` : ''}
              ${request.status === 'open' ? `
                <button onclick="closeRequest('${request.id}')" class="btn-action btn-fulfill" title="Mark as fulfilled" data-request-id="${request.id}">✔️ Close</button>
              ` : ''}
              <button onclick="viewResponses('${request.id}')" class="btn-action btn-responses" title="View responses">👥 Responses</button>
            </div>
          ` : `
            ${!isFulfilled ? `
              <button onclick="respondToRequest('${request.id}', '${request.blood_type}')" class="btn-action btn-respond" title="Respond to request">✓ Respond</button>
            ` : ''}
          `}
        </div>
      </div>
    `;
  }).join('');
}

function setupFilterButtons() {
  document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentFilter = btn.getAttribute('data-filter');
      renderRequests();
    });
  });
}

// Load notifications for requests
async function loadRequestNotifications(requests) {
  if (!currentUser) return;

  try {
    // Get all request IDs for poster's requests
    const posterRequestIds = requests
      .filter(r => r.requester_user_id === currentUser.id)
      .map(r => r.id);

    if (posterRequestIds.length === 0) return;

    // Fetch all notifications for these requests
    const { data: notifications, error } = await supabaseClient
      .from('request_notifications')
      .select('*')
      .in('request_id', posterRequestIds)
      .is('donor_id', null); // Only donor responses

    if (error) {
      console.error('Error loading notifications:', error);
      return;
    }

    // Store notifications in window object for access in cards
    window.requestNotifications = notifications || [];
  } catch (err) {
    console.error('Error in loadRequestNotifications:', err);
  }
}

// Edit blood request
function editRequest(requestId) {
  const request = allRequests.find(r => r.id === requestId);
  if (!request) {
    showMessage('Request not found', 'error');
    return;
  }

  // Open modal to edit request
  openEditRequestModal(request);
}

// Delete blood request
async function deleteRequest(requestId) {
  const confirmed = await PopupManager.deleteConfirm({
    itemName: 'blood request'
  });
  if (!confirmed) {
    return;
  }

  try {
    const { error } = await supabaseClient
      .from('blood_requests')
      .delete()
      .eq('id', requestId);

    if (error) {
      throw error;
    }

    showMessage('Blood request deleted successfully', 'success');
    await loadBloodRequests();
    renderRequests();
  } catch (err) {
    console.error('Error deleting request:', err);
    showMessage('Error deleting request: ' + err.message, 'error');
  }
}

// View responses to request
async function viewResponses(requestId) {
  try {
    const { data: responses, error } = await supabaseClient
      .from('donor_responses')
      .select('*')
      .eq('request_id', requestId)
      .order('responded_at', { ascending: false });

    if (error) {
      throw error;
    }

    openResponsesModal(requestId, responses || []);
  } catch (err) {
    console.error('Error loading responses:', err);
    showMessage('Error loading responses: ' + err.message, 'error');
  }
}

// Respond to blood request
async function respondToRequest(requestId, bloodType) {
  const request = allRequests.find(r => r.id === requestId);
  if (!request) {
    showMessage('Request not found', 'error');
    return;
  }

  // Open modal to respond
  openRespondModal(request);
}

// Open edit request modal
function openEditRequestModal(request) {
  const modal = document.createElement('div');
  modal.className = 'modal';
  modal.id = 'editRequestModal';
  modal.innerHTML = `
    <div class="modal-content">
      <div class="modal-header">
        <h2>Edit Blood Request</h2>
        <button onclick="closeModal('editRequestModal')" class="modal-close">×</button>
      </div>
      <form onsubmit="submitEditRequest(event, '${request.id}')">
        <div class="form-group">
          <label>Blood Type</label>
          <input type="text" value="${request.blood_type}" disabled style="background: #f0f0f0; cursor: not-allowed;">
        </div>
        <div class="form-group">
          <label>Units Needed</label>
          <input type="number" id="editUnits" value="${request.units_needed}" min="1" max="20" required>
        </div>
        <div class="form-group">
          <label>Hospital Name</label>
          <input type="text" id="editHospital" value="${request.hospital_name}" required>
        </div>
        <div class="form-group">
          <label>Location</label>
          <input type="text" id="editLocation" value="${request.location}" required>
        </div>
        <div class="form-group">
          <label>Reason</label>
          <textarea id="editReason" required>${request.reason}</textarea>
        </div>
        <div class="form-group">
          <label>Notes</label>
          <textarea id="editNotes">${request.notes || ''}</textarea>
        </div>
        <div class="modal-buttons">
          <button type="submit" class="btn-submit">Save Changes</button>
          <button type="button" onclick="closeModal('editRequestModal')" class="btn-cancel">Cancel</button>
        </div>
      </form>
    </div>
  `;

  document.body.appendChild(modal);
  modal.style.display = 'flex';
}

// Submit edit request
async function submitEditRequest(event, requestId) {
  event.preventDefault();

  try {
    const { error } = await supabaseClient
      .from('blood_requests')
      .update({
        units_needed: parseInt(document.getElementById('editUnits').value),
        hospital_name: document.getElementById('editHospital').value,
        location: document.getElementById('editLocation').value,
        reason: document.getElementById('editReason').value,
        notes: document.getElementById('editNotes').value,
        updated_at: new Date().toISOString()
      })
      .eq('id', requestId);

    if (error) {
      throw error;
    }

    showMessage('Blood request updated successfully', 'success');
    closeModal('editRequestModal');
    await loadBloodRequests();
    renderRequests();
  } catch (err) {
    console.error('Error updating request:', err);
    showMessage('Error updating request: ' + err.message, 'error');
  }
}

// Open responses modal
function openResponsesModal(requestId, responses) {
  const modal = document.createElement('div');
  modal.className = 'modal';
  modal.id = 'responsesModal';

  const responsesList = responses.length === 0
    ? '<p style="text-align: center; color: #999;">No responses yet</p>'
    : responses.map(resp => `
      <div class="response-item">
        <div style="display: flex; justify-content: space-between; align-items: start;">
          <div>
            <p style="font-weight: 600; margin: 0 0 0.25rem 0;">${resp.donor_name}</p>
            <p style="font-size: 0.9rem; color: #666; margin: 0;">Blood Type: ${resp.blood_type}</p>
            <p style="font-size: 0.9rem; color: #666; margin: 0;">Contact: ${resp.donor_contact}</p>
          </div>
          <span class="response-status ${resp.response_status}">${resp.response_status}</span>
        </div>
        ${resp.response_message ? `<p style="margin-top: 0.5rem; font-size: 0.9rem;">${resp.response_message}</p>` : ''}
        <div style="display: flex; gap: 0.5rem; margin-top: 0.5rem;">
          ${resp.response_status !== 'confirmed' && resp.response_status !== 'rejected' && resp.response_status !== 'completed' ? `
            <button onclick="confirmDonor('${requestId}', '${resp.id}')" class="btn-small btn-confirm">Accept</button>
          ` : ''}
          ${resp.response_status !== 'rejected' && resp.response_status !== 'completed' ? `
            <button onclick="rejectDonor('${requestId}', '${resp.id}')" class="btn-small btn-reject">Reject</button>
          ` : ''}
        </div>
      </div>
    `).join('');

  modal.innerHTML = `
    <div class="modal-content" style="max-width: 600px;">
      <div class="modal-header">
        <h2>Donor Responses</h2>
        <button onclick="closeModal('responsesModal')" class="modal-close">×</button>
      </div>
      <div class="responses-list">
        ${responsesList}
      </div>
    </div>
  `;

  document.body.appendChild(modal);
  modal.style.display = 'flex';
}

// Open respond modal
function openRespondModal(request) {
  const modal = document.createElement('div');
  modal.className = 'modal';
  modal.id = 'respondModal';
  modal.innerHTML = `
    <div class="modal-content">
      <div class="modal-header">
        <h2>Respond to Blood Request</h2>
        <button onclick="closeModal('respondModal')" class="modal-close">×</button>
      </div>
      <div style="margin-bottom: 1rem;">
        <p><strong>Blood Type Needed:</strong> ${request.blood_type}</p>
        <p><strong>Hospital:</strong> ${request.hospital_name}</p>
        <p><strong>Location:</strong> ${request.location}</p>
        <p><strong>Units:</strong> ${request.units_needed}</p>
      </div>
      <form onsubmit="submitDonorResponse(event, '${request.id}')">
        <div class="form-group">
          <label>Your Response</label>
          <select id="responseStatus" required>
            <option value="">Select your response...</option>
            <option value="interested">I'm Interested</option>
            <option value="confirmed">I Can Donate</option>
          </select>
        </div>
        <div class="form-group">
          <label>Message (optional)</label>
          <textarea id="responseMessage" placeholder="Any additional information..."></textarea>
        </div>
        <div class="modal-buttons">
          <button type="submit" class="btn-submit">Submit Response</button>
          <button type="button" onclick="closeModal('respondModal')" class="btn-cancel">Cancel</button>
        </div>
      </form>
    </div>
  `;

  document.body.appendChild(modal);
  modal.style.display = 'flex';
}

// Submit donor response
async function submitDonorResponse(event, requestId) {
  event.preventDefault();

  try {
    const currentUser = await getCurrentUser();
    if (!currentUser) {
      showMessage('Please log in to respond', 'error');
      return;
    }

    // Get donor info
    const { data: donors, error: donorError } = await supabaseClient
      .from('donors')
      .select('*')
      .eq('user_id', currentUser.id)
      .maybeSingle();

    if (donorError) {
      console.error('Error loading donor profile:', donorError);
      showMessage('Error loading donor profile: ' + donorError.message, 'error');
      return;
    }

    if (!donors) {
      showMessage('You must complete your donor profile before responding to blood requests. Please go to your profile to register.', 'error');
      return;
    }

    const status = document.getElementById('responseStatus').value;
    const message = document.getElementById('responseMessage').value || null;

    const { error } = await supabaseClient
      .from('donor_responses')
      .upsert({
        request_id: requestId,
        donor_id: donors.id,
        donor_name: donors.name,
        donor_contact: donors.contact_no,
        blood_type: donors.blood_type,
        response_status: status,
        response_message: message
      }, {
        onConflict: 'request_id,donor_id'
      });

    if (error) {
      throw error;
    }

    // Get request details to notify poster
    const request = allRequests.find(r => r.id === requestId);
    if (request && request.requester_user_id) {
      // Create notification for the poster
      await createDonorResponseNotification(requestId, donors, status);
    }

    showMessage('Response submitted successfully', 'success');
    closeModal('respondModal');
    await loadBloodRequests();
    renderRequests();
  } catch (err) {
    console.error('Error submitting response:', err);
    showMessage('Error submitting response: ' + err.message, 'error');
  }
}

// Create notification when donor responds to request
async function createDonorResponseNotification(requestId, donor, responseStatus) {
  try {
    const statusText = responseStatus === 'confirmed' ? 'confirmed they can donate' : 'is interested in your request';
    const notificationMessage = `${donor.name} ${statusText}\nContact: ${donor.contact_no}${donor.email ? '\nEmail: ' + donor.email : ''}`;

    console.log('📢 Creating notification for request:', {
      requestId,
      donorId: donor.id,
      donorName: donor.name,
      responseStatus
    });

    const { error } = await supabaseClient
      .from('request_notifications')
      .insert([{
        request_id: requestId,
        donor_id: donor.id,
        notification_type: 'in_app',
        message: notificationMessage,
        sent_at: new Date().toISOString(),
        donor_accepted: responseStatus === 'confirmed'
      }]);

    if (error) {
      console.error('❌ Error creating response notification:', error);
      console.log('This is expected if RLS policies are still being fixed');
    } else {
      console.log('✅ Notification created successfully');
    }
  } catch (err) {
    console.error('Error in createDonorResponseNotification:', err);
  }
}

// Confirm donor
async function confirmDonor(requestId, responseId) {
  try {
    const { error } = await supabaseClient
      .from('donor_responses')
      .update({
        response_status: 'confirmed',
        confirmed_at: new Date().toISOString()
      })
      .eq('id', responseId);

    if (error) {
      throw error;
    }

    showMessage('Donor confirmed successfully', 'success');
    document.getElementById('responsesModal').remove();
    await loadBloodRequests();
    renderRequests();
  } catch (err) {
    console.error('Error confirming donor:', err);
    showMessage('Error confirming donor: ' + err.message, 'error');
  }
}

// Reject donor
async function rejectDonor(requestId, responseId) {
  try {
    const { error } = await supabaseClient
      .from('donor_responses')
      .update({
        response_status: 'rejected'
      })
      .eq('id', responseId);

    if (error) {
      throw error;
    }

    showMessage('Donor rejected', 'success');
    document.getElementById('responsesModal').remove();
    await loadBloodRequests();
    renderRequests();
  } catch (err) {
    console.error('Error rejecting donor:', err);
    showMessage('Error rejecting donor: ' + err.message, 'error');
  }
}

// Close modal
function closeModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) {
    modal.remove();
  }
}

// Close request and mark as fulfilled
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
    console.log('🔍 Closing request with ID:', requestId);
    console.log('🔍 Request ID type:', typeof requestId);
    console.log('🔍 Request ID value:', JSON.stringify(requestId));

    // Call the fulfill-blood-request Supabase Edge Function
    const { data: { session } } = await supabaseClient.auth.getSession();

    if (!session?.access_token) {
      throw new Error('No session token available. Please log in again.');
    }

    const payload = {
      request_id: requestId
    };

    console.log('🔍 Sending payload:', JSON.stringify(payload));

    // Call Supabase Edge Function instead of Netlify function
    const functionUrl = `${supabaseClient.supabaseUrl}/functions/v1/fulfill-blood-request`;
    console.log('🔍 Function URL:', functionUrl);

    const response = await fetch(functionUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${session.access_token}`
      },
      body: JSON.stringify(payload)
    });

    console.log('🔍 Response status:', response.status);

    const data = await response.json();

    console.log('🔍 Response data:', data);

    if (!response.ok) {
      throw new Error(data.error || `Failed to fulfill request (Status: ${response.status})`);
    }

    showMessage(`Request marked as fulfilled. ${data.donors_notified} donor${data.donors_notified !== 1 ? 's' : ''} notified.`, 'success');
    await loadBloodRequests();
    renderRequests();
  } catch (err) {
    console.error('❌ Error closing request:', err);
    console.error('❌ Full error details:', err.message);
    showMessage('Error closing request: ' + err.message, 'error');
  }
}

function showMessage(message, type = 'info') {
  const messageEl = document.getElementById('messageContainer');
  messageEl.textContent = message;
  messageEl.className = 'message ' + type;
  messageEl.classList.remove('hide');

  if (type === 'success') {
    setTimeout(() => {
      messageEl.classList.add('hide');
    }, 5000);
  }
}
