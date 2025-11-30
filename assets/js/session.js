// Session Management - Keep donor logged in and handle inactivity timeout
const SessionManager = {
  INACTIVITY_TIMEOUT: 30 * 60 * 1000, // 30 minutes
  WARNING_TIME: 25 * 60 * 1000, // 25 minutes
  warningShown: false,
  inactivityTimer: null,
  warningTimer: null,

  init() {
    // Only initialize on protected pages (profile, admin)
    if (!this.isProtectedPage()) {
      return;
    }

    // Set up inactivity tracking
    this.setupInactivityTracking();
  },

  isProtectedPage() {
    const path = window.location.pathname;
    return path.includes('profile.html') || path.includes('admin.html');
  },

  setupInactivityTracking() {
    // Track user activity
    ['mousedown', 'keydown', 'scroll', 'touchstart', 'click'].forEach(event => {
      document.addEventListener(event, () => {
        this.resetInactivityTimer();
      }, true);
    });

    // Start the timer
    this.startInactivityTimer();
  },

  startInactivityTimer() {
    this.clearTimers();
    this.warningShown = false;

    // Show warning at 25 minutes
    this.warningTimer = setTimeout(() => {
      this.showSessionWarning();
    }, this.WARNING_TIME);

    // Auto-logout at 30 minutes
    this.inactivityTimer = setTimeout(() => {
      this.autoLogout();
    }, this.INACTIVITY_TIMEOUT);
  },

  resetInactivityTimer() {
    // Only reset if not already warning
    if (!this.warningShown) {
      this.startInactivityTimer();
    }
  },

  showSessionWarning() {
    this.warningShown = true;

    // Check if warning modal already exists
    if (document.getElementById('sessionWarningModal')) {
      document.getElementById('sessionWarningModal').style.display = 'block';
      return;
    }

    // Create warning modal
    const modal = document.createElement('div');
    modal.id = 'sessionWarningModal';
    modal.className = 'session-warning-modal';
    modal.innerHTML = `
      <div class="session-warning-content">
        <h2>Session Expiring Soon</h2>
        <p>Your session will expire in 5 minutes due to inactivity.</p>
        <p>Would you like to continue?</p>
        <div class="session-warning-buttons">
          <button id="continueSessionBtn" class="btn-continue">Continue Session</button>
          <button id="logoutNowBtn" class="btn-logout-now">Logout</button>
        </div>
      </div>
    `;

    // Add styles
    const style = document.createElement('style');
    style.textContent = `
      .session-warning-modal {
        display: flex;
        position: fixed;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        background: rgba(0, 0, 0, 0.5);
        align-items: center;
        justify-content: center;
        z-index: 9999;
      }

      .session-warning-content {
        background: white;
        padding: 2rem;
        border-radius: 1rem;
        max-width: 400px;
        box-shadow: 0 10px 40px rgba(0, 0, 0, 0.2);
        text-align: center;
      }

      body.dark-mode .session-warning-content {
        background: #1a1a1a;
        color: #f0f0f0;
      }

      .session-warning-content h2 {
        margin: 0 0 1rem 0;
        color: #dc2626;
      }

      .session-warning-content p {
        margin: 0.5rem 0;
        color: #666;
      }

      body.dark-mode .session-warning-content p {
        color: #999;
      }

      .session-warning-buttons {
        display: flex;
        gap: 1rem;
        margin-top: 1.5rem;
      }

      .btn-continue,
      .btn-logout-now {
        flex: 1;
        padding: 0.75rem;
        border: none;
        border-radius: 0.5rem;
        font-weight: 600;
        cursor: pointer;
        transition: all 0.2s ease;
      }

      .btn-continue {
        background: #dc2626;
        color: white;
      }

      .btn-continue:hover {
        background: #b91c1c;
      }

      .btn-logout-now {
        background: #e5e7eb;
        color: #1a1a1a;
        border: 1px solid #d1d5db;
      }

      .btn-logout-now:hover {
        background: #d1d5db;
      }

      body.dark-mode .btn-logout-now {
        background: #252525;
        color: #f0f0f0;
        border-color: #333333;
      }

      body.dark-mode .btn-logout-now:hover {
        background: #333333;
      }
    `;

    document.head.appendChild(style);
    document.body.appendChild(modal);

    // Add event listeners
    document.getElementById('continueSessionBtn').addEventListener('click', () => {
      modal.remove();
      this.resetInactivityTimer();
    });

    document.getElementById('logoutNowBtn').addEventListener('click', () => {
      this.autoLogout();
    });
  },

  autoLogout() {
    this.clearTimers();
    this.performLogout('Your session has expired due to inactivity.');
  },

  performLogout(message) {
    const supabaseClient = window.supabaseClient;
    supabaseClient.auth.signOut().then(() => {
      if (message) {
        localStorage.setItem('logoutMessage', message);
      }
      // Redirect to admin login if on admin page, otherwise user login
      const isAdminPage = window.location.pathname.includes('admin.html');
      window.location.href = isAdminPage ? 'login-admin.html' : 'login-user.html';
    });
  },

  clearTimers() {
    if (this.inactivityTimer) {
      clearTimeout(this.inactivityTimer);
    }
    if (this.warningTimer) {
      clearTimeout(this.warningTimer);
    }
  }
};

// Initialize on page load
document.addEventListener('DOMContentLoaded', () => {
  SessionManager.init();
});
