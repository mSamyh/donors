/**
 * Unified Popup/Modal System for Kulhudhuffushi Blood Donors
 * Provides consistent UI for all confirmations, alerts, and notifications
 */

const PopupManager = {
  // Default styles for all popups
  defaultStyles: `
    .popup-overlay {
      position: fixed;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      background: rgba(0, 0, 0, 0.5);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 10000;
      animation: fadeIn 0.2s ease-out;
    }

    @keyframes fadeIn {
      from {
        opacity: 0;
      }
      to {
        opacity: 1;
      }
    }

    @keyframes slideIn {
      from {
        transform: translateY(-20px);
        opacity: 0;
      }
      to {
        transform: translateY(0);
        opacity: 1;
      }
    }

    .popup-content {
      background: white;
      border-radius: 0.75rem;
      box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
      max-width: 500px;
      width: 90%;
      max-height: 90vh;
      overflow-y: auto;
      animation: slideIn 0.3s ease-out;
    }

    body.dark-mode .popup-content {
      background: #1a1a1a;
      color: #f0f0f0;
    }

    .popup-header {
      padding: 1.5rem;
      border-bottom: 1px solid #e5e7eb;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    body.dark-mode .popup-header {
      border-bottom-color: #333333;
    }

    .popup-header h2 {
      margin: 0;
      font-size: 1.25rem;
      color: #1a1a1a;
      font-weight: 700;
    }

    body.dark-mode .popup-header h2 {
      color: #f0f0f0;
    }

    .popup-close {
      background: none;
      border: none;
      font-size: 1.5rem;
      cursor: pointer;
      color: #999999;
      padding: 0;
      width: 32px;
      height: 32px;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: color 0.2s ease;
    }

    .popup-close:hover {
      color: #1a1a1a;
    }

    body.dark-mode .popup-close:hover {
      color: #f0f0f0;
    }

    .popup-body {
      padding: 1.5rem;
      color: #1a1a1a;
    }

    body.dark-mode .popup-body {
      color: #f0f0f0;
    }

    .popup-body p {
      margin: 0 0 1rem 0;
      line-height: 1.6;
    }

    .popup-body p:last-child {
      margin-bottom: 0;
    }

    .popup-footer {
      padding: 1rem 1.5rem;
      border-top: 1px solid #e5e7eb;
      display: flex;
      gap: 0.75rem;
      justify-content: flex-end;
    }

    body.dark-mode .popup-footer {
      border-top-color: #333333;
    }

    .popup-btn {
      padding: 0.65rem 1.25rem;
      border: none;
      border-radius: 0.5rem;
      font-weight: 600;
      font-size: 0.9rem;
      cursor: pointer;
      transition: all 0.2s ease;
      min-width: 100px;
    }

    .popup-btn:hover {
      transform: translateY(-1px);
    }

    .popup-btn-primary {
      background: #dc2626;
      color: white;
    }

    .popup-btn-primary:hover {
      background: #b91c1c;
    }

    .popup-btn-secondary {
      background: #e5e7eb;
      color: #1a1a1a;
      border: 1px solid #d1d5db;
    }

    .popup-btn-secondary:hover {
      background: #d1d5db;
    }

    body.dark-mode .popup-btn-secondary {
      background: #333333;
      color: #f0f0f0;
      border-color: #444444;
    }

    body.dark-mode .popup-btn-secondary:hover {
      background: #444444;
    }

    .popup-btn-danger {
      background: #ef4444;
      color: white;
    }

    .popup-btn-danger:hover {
      background: #dc2626;
    }

    .popup-btn-success {
      background: #10b981;
      color: white;
    }

    .popup-btn-success:hover {
      background: #059669;
    }

    .popup-icon {
      font-size: 3rem;
      text-align: center;
      margin-bottom: 1rem;
    }

    .popup-message {
      text-align: center;
      color: #666666;
      margin: 1rem 0;
    }

    body.dark-mode .popup-message {
      color: #999999;
    }
  `,

  /**
   * Initialize popup styles
   */
  init() {
    if (!document.getElementById('popup-styles')) {
      const style = document.createElement('style');
      style.id = 'popup-styles';
      style.textContent = this.defaultStyles;
      document.head.appendChild(style);
    }
  },

  /**
   * Confirmation popup - asks user to confirm action
   */
  confirm(options) {
    return new Promise((resolve) => {
      this.init();

      const {
        title = 'Confirm Action',
        message = 'Are you sure?',
        confirmText = 'Confirm',
        cancelText = 'Cancel',
        isDangerous = false,
        icon = '⚠️'
      } = options;

      const overlay = document.createElement('div');
      overlay.className = 'popup-overlay';
      overlay.id = `popup-${Date.now()}`;

      overlay.innerHTML = `
        <div class="popup-content">
          <div class="popup-header">
            <h2>${title}</h2>
            <button class="popup-close" onclick="document.getElementById('${overlay.id}').remove()">&times;</button>
          </div>
          <div class="popup-body">
            <div class="popup-icon">${icon}</div>
            <div class="popup-message">${message}</div>
          </div>
          <div class="popup-footer">
            <button class="popup-btn popup-btn-secondary" onclick="document.getElementById('${overlay.id}').remove()">
              ${cancelText}
            </button>
            <button class="popup-btn ${isDangerous ? 'popup-btn-danger' : 'popup-btn-primary'}" id="confirm-btn-${overlay.id}">
              ${confirmText}
            </button>
          </div>
        </div>
      `;

      document.body.appendChild(overlay);

      const confirmBtn = document.getElementById(`confirm-btn-${overlay.id}`);
      confirmBtn.focus();

      const handleConfirm = () => {
        overlay.remove();
        resolve(true);
      };

      const handleCancel = () => {
        overlay.remove();
        resolve(false);
      };

      confirmBtn.addEventListener('click', handleConfirm);
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) handleCancel();
      });

      // Allow Escape key to cancel
      const handleEscape = (e) => {
        if (e.key === 'Escape') {
          handleCancel();
          document.removeEventListener('keydown', handleEscape);
        }
      };
      document.addEventListener('keydown', handleEscape);
    });
  },

  /**
   * Alert popup - shows message to user
   */
  alert(options) {
    return new Promise((resolve) => {
      this.init();

      const {
        title = 'Alert',
        message = '',
        buttonText = 'OK',
        icon = 'ℹ️'
      } = options;

      const overlay = document.createElement('div');
      overlay.className = 'popup-overlay';
      overlay.id = `popup-${Date.now()}`;

      overlay.innerHTML = `
        <div class="popup-content">
          <div class="popup-header">
            <h2>${title}</h2>
            <button class="popup-close" onclick="document.getElementById('${overlay.id}').remove()">&times;</button>
          </div>
          <div class="popup-body">
            <div class="popup-icon">${icon}</div>
            <div class="popup-message">${message}</div>
          </div>
          <div class="popup-footer">
            <button class="popup-btn popup-btn-primary" id="alert-btn-${overlay.id}">
              ${buttonText}
            </button>
          </div>
        </div>
      `;

      document.body.appendChild(overlay);

      const alertBtn = document.getElementById(`alert-btn-${overlay.id}`);
      alertBtn.focus();

      const handleClose = () => {
        overlay.remove();
        resolve();
      };

      alertBtn.addEventListener('click', handleClose);
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) handleClose();
      });

      const handleEscape = (e) => {
        if (e.key === 'Escape') {
          handleClose();
          document.removeEventListener('keydown', handleEscape);
        }
      };
      document.addEventListener('keydown', handleEscape);
    });
  },

  /**
   * Success popup - shows success message
   */
  success(options) {
    const {
      title = 'Success!',
      message = 'Operation completed successfully',
      duration = 3000,
      icon = '✓'
    } = options;

    this.alert({
      title,
      message,
      buttonText: 'Close',
      icon
    });

    if (duration) {
      setTimeout(() => {
        const overlay = document.querySelector('.popup-overlay');
        if (overlay) overlay.remove();
      }, duration);
    }
  },

  /**
   * Error popup - shows error message
   */
  error(options) {
    const {
      title = 'Error',
      message = 'An error occurred',
      icon = '✕'
    } = options;

    return this.alert({
      title,
      message,
      buttonText: 'OK',
      icon
    });
  },

  /**
   * Delete confirmation popup - specialized for delete operations
   */
  deleteConfirm(options) {
    const {
      itemName = 'this item',
      message = `Are you sure you want to delete ${itemName}? This action cannot be undone.`,
      icon = '🗑️'
    } = options;

    return this.confirm({
      title: '⚠️ Confirm Delete',
      message,
      confirmText: 'Delete',
      cancelText: 'Cancel',
      isDangerous: true,
      icon
    });
  },

  /**
   * Action confirmation popup - for other actions
   */
  actionConfirm(options) {
    const {
      title = 'Confirm Action',
      message = 'Are you sure?',
      actionText = 'Continue',
      icon = '⚠️'
    } = options;

    return this.confirm({
      title,
      message,
      confirmText: actionText,
      cancelText: 'Cancel',
      isDangerous: false,
      icon
    });
  },

  /**
   * Logout confirmation popup
   */
  logoutConfirm() {
    return this.confirm({
      title: '👋 Logout',
      message: 'Are you sure you want to logout?',
      confirmText: 'Logout',
      cancelText: 'Cancel',
      isDangerous: false,
      icon: '👋'
    });
  },

  /**
   * Input dialog - get user input
   */
  input(options) {
    return new Promise((resolve) => {
      this.init();

      const {
        title = 'Input',
        message = 'Please enter:',
        placeholder = '',
        inputType = 'text',
        defaultValue = '',
        confirmText = 'OK',
        cancelText = 'Cancel'
      } = options;

      const overlay = document.createElement('div');
      overlay.className = 'popup-overlay';
      overlay.id = `popup-${Date.now()}`;

      overlay.innerHTML = `
        <div class="popup-content">
          <div class="popup-header">
            <h2>${title}</h2>
            <button class="popup-close" onclick="document.getElementById('${overlay.id}').remove()">&times;</button>
          </div>
          <div class="popup-body">
            <p>${message}</p>
            <input
              type="${inputType}"
              id="popup-input-${overlay.id}"
              placeholder="${placeholder}"
              value="${defaultValue}"
              style="width: 100%; padding: 0.75rem; border: 1px solid #e5e7eb; border-radius: 0.5rem; font-size: 1rem; box-sizing: border-box;"
            />
          </div>
          <div class="popup-footer">
            <button class="popup-btn popup-btn-secondary" onclick="document.getElementById('${overlay.id}').remove()">
              ${cancelText}
            </button>
            <button class="popup-btn popup-btn-primary" id="input-confirm-${overlay.id}">
              ${confirmText}
            </button>
          </div>
        </div>
      `;

      document.body.appendChild(overlay);

      const input = document.getElementById(`popup-input-${overlay.id}`);
      const confirmBtn = document.getElementById(`input-confirm-${overlay.id}`);

      input.focus();
      input.select();

      const handleConfirm = () => {
        const value = input.value;
        overlay.remove();
        resolve(value);
      };

      const handleCancel = () => {
        overlay.remove();
        resolve(null);
      };

      confirmBtn.addEventListener('click', handleConfirm);
      input.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') handleConfirm();
      });
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) handleCancel();
      });

      const handleEscape = (e) => {
        if (e.key === 'Escape') {
          handleCancel();
          document.removeEventListener('keydown', handleEscape);
        }
      };
      document.addEventListener('keydown', handleEscape);
    });
  },

  /**
   * Toast notification - small notification in corner
   */
  toast(options) {
    const {
      message = 'Notification',
      type = 'info',
      duration = 3000,
      position = 'top-right'
    } = options;

    const toastContainer = document.getElementById('toastContainer') || this.createToastContainer();

    const toast = document.createElement('div');
    toast.className = `toast toast-${type} toast-show`;
    toast.textContent = message;

    toastContainer.appendChild(toast);

    if (duration) {
      setTimeout(() => {
        toast.classList.remove('toast-show');
        setTimeout(() => toast.remove(), 300);
      }, duration);
    }
  },

  /**
   * Create toast container if it doesn't exist
   */
  createToastContainer() {
    const container = document.createElement('div');
    container.id = 'toastContainer';
    container.className = 'toast-container';
    document.body.appendChild(container);
    return container;
  }
};

// Initialize on page load
document.addEventListener('DOMContentLoaded', () => {
  PopupManager.init();
});

// Export for use
if (typeof module !== 'undefined' && module.exports) {
  module.exports = PopupManager;
}
