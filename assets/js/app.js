let supabaseClientApp = window.supabaseClient;
const PAGE_SIZE = 10;

// Helper function to ensure supabaseClientApp is initialized
async function ensureSupabaseClient() {
  if (supabaseClientApp) return;

  let retries = 0;
  while (!supabaseClientApp && retries < 50) {
    // Check if window.supabaseClient has been set
    if (window.supabaseClient) {
      supabaseClientApp = window.supabaseClient;
      console.log('✅ supabaseClientApp initialized in ensureSupabaseClient');
      return;
    }
    await new Promise(r => setTimeout(r, 100));
    retries++;
  }

  if (!supabaseClientApp) {
    throw new Error('Supabase client failed to initialize');
  }
}
const CACHE_KEY = 'donorsCache';
const CACHE_EXPIRY = 5 * 60 * 1000; // 5 minutes
const SEARCH_DEBOUNCE = 300;
const RECOVERY_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

let currentPage = 1;
let totalPages = 1;
let allDonorsData = [];
let searchHistory = [];
let contactLog = {};
let currentBloodFilter = '';
let searchDebounceTimer = null;
let lastCacheTime = 0;
let currentUser = null;
let hiddenDonorCount = 0;
let realtimeSubscription = null;

function getAvailabilityInfo(lastDonated) {
  // If no donation date is set, show blank availability and keep visible
  if (!lastDonated) {
    return {
      status: 'no_history',
      label: '',
      className: '',
      hidden: false,
      daysUntilVisible: null,
      nextAvailableDate: null,
    };
  }

  const donatedDate = new Date(lastDonated);
  if (Number.isNaN(donatedDate.getTime())) {
    return {
      status: 'no_history',
      label: '',
      className: '',
      hidden: false,
      daysUntilVisible: null,
      nextAvailableDate: null,
    };
  }

  const now = Date.now();
  const diffDays = Math.floor((now - donatedDate.getTime()) / DAY_MS);

  // If more than 90 days have passed, donor is available
  if (diffDays >= RECOVERY_DAYS) {
    return {
      status: 'available',
      label: '✅ Available',
      className: '',
      hidden: false,
      daysUntilVisible: 0,
      nextAvailableDate: donatedDate,
    };
  }

  // If less than 90 days have passed, donor is resting but still visible
  const daysRemaining = RECOVERY_DAYS - diffDays;
  return {
    status: 'resting',
    label: `⏳ Available in ${daysRemaining} Day${daysRemaining === 1 ? '' : 's'}`,
    className: 'not-available',
    hidden: false,
    daysUntilVisible: daysRemaining,
    nextAvailableDate: new Date(donatedDate.getTime() + RECOVERY_DAYS * DAY_MS),
  };
}

// Check if user is logged in and update header
async function checkUserSession() {
  try {
    await ensureSupabaseClient();
    const { data: { user }, error } = await supabaseClientApp.auth.getUser();

    if (user) {
      currentUser = user;
      showProfileSection(user);
    } else {
      showGuestSection();
    }
  } catch (err) {
    showGuestSection();
  }
}

function showProfileSection(user) {
  const userProfileSection = document.getElementById('userProfileSection');
  const guestActionsSection = document.getElementById('guestActionsSection');
  const beADonorAnnouncement = document.getElementById('beADonorAnnouncement');

  if (userProfileSection && guestActionsSection) {
    userProfileSection.style.display = 'flex';
    guestActionsSection.style.display = 'none';

    // Hide "Be a Donor" announcement when user is logged in
    if (beADonorAnnouncement) {
      beADonorAnnouncement.style.display = 'none';
    }

    // Get donor info to show name initial and set profile button href
    supabaseClientApp
      .from('donors')
      .select('id, name')
      .eq('user_id', user.id)
      .single()
      .then(({ data: donor }) => {
        if (donor) {
          // Set profile button to link to user's own profile page
          const profileBtn = document.getElementById('profileAvatarBtn');
          if (profileBtn) {
            const config = window.APP_CONFIG || {};
            const profilePage = config.PAGES?.PROFILE || 'profile.html';
            profileBtn.href = profilePage;
          }

          // Set initial
          if (donor.name) {
            const initial = donor.name.charAt(0).toUpperCase();
            document.getElementById('profileAvatarText').textContent = initial;
          }
        }
      })
      .catch(() => {
        // If donor not found, keep default
      });

    // Add logout handler
    document.getElementById('logoutHeaderBtn').addEventListener('click', async () => {
      try {
        await supabaseClientApp.auth.signOut();
        const config = window.APP_CONFIG || {};
        const homePage = config.PAGES?.HOME || 'index.html';
        window.location.href = homePage;
      } catch (err) {
        alert('Error logging out: ' + err.message);
      }
    });
  }
}

function showGuestSection() {
  const userProfileSection = document.getElementById('userProfileSection');
  const guestActionsSection = document.getElementById('guestActionsSection');
  const beADonorAnnouncement = document.getElementById('beADonorAnnouncement');

  if (userProfileSection && guestActionsSection) {
    userProfileSection.style.display = 'none';
    guestActionsSection.style.display = 'flex';

    // Show "Be a Donor" announcement when user is logged out
    if (beADonorAnnouncement) {
      beADonorAnnouncement.style.display = 'block';
    }
  }
}

// Initialize everything
function initSearchHistory() {
  const saved = localStorage.getItem('searchHistory');
  if (saved) {
    try {
      searchHistory = JSON.parse(saved);
    } catch (e) {
      searchHistory = [];
    }
  }
}

function saveSearchHistory() {
  localStorage.setItem('searchHistory', JSON.stringify(searchHistory.slice(0, 5)));
}

function initContactLog() {
  const saved = localStorage.getItem('contactLog');
  if (saved) {
    try {
      contactLog = JSON.parse(saved);
    } catch (e) {
      contactLog = {};
    }
  }
}

function saveContactLog() {
  localStorage.setItem('contactLog', JSON.stringify(contactLog));
}

function logContact(donorId) {
  contactLog[donorId] = new Date().toISOString();
  saveContactLog();
}

// Caching functions
function getCachedDonors() {
  const cached = localStorage.getItem(CACHE_KEY);
  if (!cached) return null;

  try {
    const { data, timestamp } = JSON.parse(cached);
    if (Date.now() - timestamp < CACHE_EXPIRY) {
      return data;
    }
  } catch (e) {
    return null;
  }
  return null;
}

function setCachedDonors(data) {
  localStorage.setItem(CACHE_KEY, JSON.stringify({
    data,
    timestamp: Date.now()
  }));
  lastCacheTime = Date.now();
}

function clearDonorsCache() {
  localStorage.removeItem(CACHE_KEY);
}

// Debounce search
function debounceSearch(fn, delay) {
  return function(...args) {
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = setTimeout(() => fn(...args), delay);
  };
}

// Toast notifications
function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  toast.className = 'toast toast-' + type;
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

function filterDonors(donors) {
  const search = document.getElementById('searchInput').value.trim().toLowerCase();

  const filtered = donors.filter((donor) => {
    const matchSearch = !search ||
      (donor.name && donor.name.toLowerCase().includes(search)) ||
      (donor.contact_no && donor.contact_no.includes(search));

    const matchBlood = !currentBloodFilter ||
      currentBloodFilter === 'all' ||
      donor.blood_type === currentBloodFilter;

    return matchSearch && matchBlood;
  });

  hiddenDonorCount = 0;

  // Cache availability info to avoid redundant calculations
  const availabilityCache = new Map();
  function getCachedAvailabilityInfo(lastDonated) {
    if (!availabilityCache.has(lastDonated)) {
      availabilityCache.set(lastDonated, getAvailabilityInfo(lastDonated));
    }
    return availabilityCache.get(lastDonated);
  }

  // Categorize donors by priority: first-time → available → resting → blank
  const firstTimeDonors = filtered.filter(donor => donor.is_first_time_donor === true);
  const nonFirstTimeDonors = filtered.filter(donor => donor.is_first_time_donor !== true);

  const availableDonors = nonFirstTimeDonors.filter(donor => {
    return getCachedAvailabilityInfo(donor.last_donated).status === 'available';
  });
  const restingDonors = nonFirstTimeDonors.filter(donor => {
    return getCachedAvailabilityInfo(donor.last_donated).status === 'resting';
  });
  const blankDonors = nonFirstTimeDonors.filter(donor => {
    return getCachedAvailabilityInfo(donor.last_donated).status === 'no_history';
  });

  // Sort within each category
  firstTimeDonors.sort((a, b) => {
    const countDiff = (b.donation_count || 0) - (a.donation_count || 0);
    if (countDiff !== 0) return countDiff;
    return new Date(b.created_at) - new Date(a.created_at);
  });

  availableDonors.sort((a, b) => {
    const countDiff = (b.donation_count || 0) - (a.donation_count || 0);
    if (countDiff !== 0) return countDiff;
    return new Date(b.created_at) - new Date(a.created_at);
  });

  restingDonors.sort((a, b) => {
    const aInfo = getCachedAvailabilityInfo(a.last_donated);
    const bInfo = getCachedAvailabilityInfo(b.last_donated);
    const daysA = aInfo.daysUntilVisible || 0;
    const daysB = bInfo.daysUntilVisible || 0;
    if (daysA !== daysB) return daysA - daysB;
    const countDiff = (b.donation_count || 0) - (a.donation_count || 0);
    if (countDiff !== 0) return countDiff;
    return new Date(b.created_at) - new Date(a.created_at);
  });

  blankDonors.sort((a, b) => {
    const countDiff = (b.donation_count || 0) - (a.donation_count || 0);
    if (countDiff !== 0) return countDiff;
    return new Date(b.created_at) - new Date(a.created_at);
  });

  const sorted = [...firstTimeDonors, ...availableDonors, ...restingDonors, ...blankDonors];

  return sorted;
}

function renderTableRows(donors) {
  const container = document.getElementById('donorTable');
  const statusArea = document.getElementById('statusArea');

  console.log('=== RENDER DEBUG ===');
  console.log('Rendering', donors.length, 'donors');

  if (!donors || donors.length === 0) {
    container.innerHTML = '<div class="empty-state">No donors match your filters.</div>';
    statusArea.textContent = '';
    return;
  }

  statusArea.textContent = '';

  let html = '<div class="donor-list-container"><table class="donor-table"><thead><tr><th>USER</th><th>BLOOD GROUP</th><th>LOCATION</th><th>CONTACT</th><th>AVAILABILITY</th></tr></thead><tbody>';

  donors.forEach((donor) => {
    const initial = (donor.name || 'D').charAt(0).toUpperCase();
    const contactNo = donor.contact_no || 'N/A';
    const availabilityInfo = getAvailabilityInfo(donor.last_donated);
    const location = donor.island && donor.atoll ? donor.island + ', ' + donor.atoll : donor.island || donor.atoll || 'N/A';

    // Show as available if: eligible (90+ days) OR first-time donor (marked) AND (no toggle value OR is_available = true)
    const isFirstTimeDonor = donor.is_first_time_donor === true;
    const isEligibleByDays = availabilityInfo.status === 'available';
    const isEligible = isEligibleByDays || isFirstTimeDonor;
    const isManuallyAvailable = donor.is_available !== false; // Default to true if null/undefined
    const isCurrentlyAvailable = isEligible && isManuallyAvailable;
    const isIneligible = availabilityInfo.status !== 'available' && !isFirstTimeDonor; // Not yet eligible (< 90 days) and not first-time
    const isEligibleButUnavailable = isEligible && donor.is_available === false; // Eligible but explicitly toggled off

    // Determine availability label
    let availabilityLabel = '';
    if (isCurrentlyAvailable) {
      if (isFirstTimeDonor) {
        availabilityLabel = '🌟 First Time Donor';
      } else {
        availabilityLabel = '✅ Available';
      }
    } else if (isEligibleButUnavailable) {
      availabilityLabel = '⭕ Unavailable';
    } else {
      availabilityLabel = availabilityInfo.label;
    }

    const config = window.APP_CONFIG || {};
    const donorProfilePage = config.PAGES?.DONOR_PROFILE || 'donor-profile.html';

    // Check if donor is in top 3
    const rankBadge = window.leaderboardFunctions ? window.leaderboardFunctions.getRankingBadge(donor.id) : '';

    html += '<tr class="donor-row ' + (isCurrentlyAvailable ? 'available' : (isIneligible ? 'resting' : 'available')) + '">';
    html += '<td><div class="donor-name-cell"><a href="' + donorProfilePage + '?id=' + donor.id + '&readonly=true" class="donor-profile-link" style="text-decoration: none; color: inherit; display: flex; align-items: center; gap: 0.5rem;"><div style="position: relative; display: inline-flex;"><div class="donor-avatar donor-avatar-' + donor.id + '" data-donor-id="' + donor.id + '">' + initial + '</div>' + rankBadge + '</div><span class="donor-name">' + (donor.name || 'Unnamed') + '</span></a></div></td>';
    html += '<td><span class="blood-type">' + (donor.blood_type || 'N/A') + '</span></td>';
    html += '<td>' + location + '</td>';
    html += '<td>' + (donor.contact_no ? '<a href="tel:' + donor.contact_no + '" class="contact-btn">' + contactNo + '</a>' : contactNo) + '</td>';
    html += '<td><span class="availability ' + (isCurrentlyAvailable ? 'yes' : 'no') + '">' + availabilityLabel + '</span></td>';
    html += '</tr>';
  });

  html += '</tbody></table></div>';

  container.innerHTML = html;

  // Load profile pictures for all donors
  loadProfilePicturesForList(donors);

  // Add hover effect for clickable avatars
  container.querySelectorAll('.donor-avatar-link').forEach(link => {
    link.addEventListener('mouseenter', () => {
      link.querySelector('.donor-avatar').style.transform = 'scale(1.1)';
      link.querySelector('.donor-avatar').style.cursor = 'pointer';
    });
    link.addEventListener('mouseleave', () => {
      link.querySelector('.donor-avatar').style.transform = 'scale(1)';
    });
  });
}

async function loadProfilePicturesForList(donors) {
  try {
    const donorIds = donors.map(d => d.id);
    if (donorIds.length === 0) return;

    const { data: pictures, error } = await supabaseClientApp
      .from('profile_pictures')
      .select('donor_id, picture_url')
      .in('donor_id', donorIds);

    if (error) {
      console.error('Error loading profile pictures:', error);
      return;
    }

    if (!pictures || pictures.length === 0) return;

    const pictureMap = new Map();
    pictures.forEach(pic => {
      pictureMap.set(pic.donor_id, pic.picture_url);
    });

    pictureMap.forEach((pictureUrl, donorId) => {
      const avatarElement = document.querySelector('.donor-avatar-' + donorId);
      if (avatarElement) {
        const img = document.createElement('img');
        img.src = pictureUrl;
        img.style.width = '100%';
        img.style.height = '100%';
        img.style.borderRadius = '50%';
        img.style.objectFit = 'cover';
        avatarElement.textContent = '';
        avatarElement.appendChild(img);
      }
    });
  } catch (err) {
    console.error('Error loading profile pictures:', err);
  }
}

function updatePagination() {
  const donorCountEl = document.getElementById('donorCount');
  const pageNumbersEl = document.getElementById('pageNumbers');

  const totalDonors = filterDonors(allDonorsData).length;
  donorCountEl.textContent = totalDonors + ' donors';

  pageNumbersEl.innerHTML = '';

  // Determine if we're on mobile
  const isMobile = window.innerWidth < 768;
  const maxVisiblePages = isMobile ? 3 : 5;

  // Calculate visible page range
  let startPage = Math.max(1, currentPage - Math.floor(maxVisiblePages / 2));
  let endPage = Math.min(totalPages, startPage + maxVisiblePages - 1);

  // Adjust start if end is capped
  if (endPage - startPage + 1 < maxVisiblePages) {
    startPage = Math.max(1, endPage - maxVisiblePages + 1);
  }

  // Add PREV button for mobile and all screens
  if (currentPage > 1) {
    const prevBtn = document.createElement('button');
    prevBtn.className = 'page-btn page-btn-prev';
    prevBtn.textContent = '← PREV';
    prevBtn.addEventListener('click', () => {
      loadDonors(currentPage - 1);
      window.scrollTo(0, 0);
    });
    pageNumbersEl.appendChild(prevBtn);
  }

  // Add first page button if not visible
  if (startPage > 1) {
    const firstBtn = document.createElement('button');
    firstBtn.className = 'page-btn';
    firstBtn.textContent = '1';
    firstBtn.addEventListener('click', () => {
      loadDonors(1);
      window.scrollTo(0, 0);
    });
    pageNumbersEl.appendChild(firstBtn);

    // Add ellipsis if there's a gap
    if (startPage > 2) {
      const ellipsis = document.createElement('span');
      ellipsis.className = 'page-ellipsis';
      ellipsis.textContent = '...';
      pageNumbersEl.appendChild(ellipsis);
    }
  }

  // Create visible page buttons
  for (let i = startPage; i <= endPage; i++) {
    const btn = document.createElement('button');
    btn.className = 'page-btn ' + (i === currentPage ? 'active' : '');
    btn.textContent = i;
    btn.addEventListener('click', () => {
      loadDonors(i);
      window.scrollTo(0, 0);
    });
    pageNumbersEl.appendChild(btn);
  }

  // Add last page button if not visible
  if (endPage < totalPages) {
    // Add ellipsis if there's a gap
    if (endPage < totalPages - 1) {
      const ellipsis = document.createElement('span');
      ellipsis.className = 'page-ellipsis';
      ellipsis.textContent = '...';
      pageNumbersEl.appendChild(ellipsis);
    }

    const lastBtn = document.createElement('button');
    lastBtn.className = 'page-btn';
    lastBtn.textContent = totalPages;
    lastBtn.addEventListener('click', () => {
      loadDonors(totalPages);
      window.scrollTo(0, 0);
    });
    pageNumbersEl.appendChild(lastBtn);
  }

  // Add NEXT button
  if (currentPage < totalPages) {
    const nextBtn = document.createElement('button');
    nextBtn.className = 'page-btn page-btn-next';
    nextBtn.textContent = 'NEXT →';
    nextBtn.addEventListener('click', () => {
      loadDonors(currentPage + 1);
      window.scrollTo(0, 0);
    });
    pageNumbersEl.appendChild(nextBtn);
  }
}

function updateSearchHistory() {
  const search = document.getElementById('searchInput').value.trim();
  const historyDiv = document.getElementById('searchHistory');

  if (!search) {
    historyDiv.innerHTML = '';
    return;
  }

  const filtered = searchHistory.filter(item => item.toLowerCase().includes(search.toLowerCase()));

  if (filtered.length === 0) {
    historyDiv.innerHTML = '';
    return;
  }

  historyDiv.innerHTML = filtered.map(item =>
    '<div class="history-item" data-search="' + item + '">' + item + '</div>'
  ).join('');

  historyDiv.querySelectorAll('.history-item').forEach(item => {
    item.addEventListener('click', (e) => {
      document.getElementById('searchInput').value = e.target.getAttribute('data-search');
      historyDiv.innerHTML = '';
      loadDonors(1);
    });
  });
}

async function loadDonors(page = 1) {
  const statusArea = document.getElementById('statusArea');

  // Ensure Supabase client is initialized before querying
  try {
    await ensureSupabaseClient();
  } catch (err) {
    console.error('Supabase client not available:', err);
    statusArea.innerHTML = '<span class="empty-state">Connection error. Please refresh the page.</span>';
    showToast('Connection error. Please refresh the page.', 'error');
    return;
  }

  // Try to use cached data first (but always fetch fresh on initial page load)
  let cachedData = getCachedDonors();
  if (cachedData && page > 1) {
    allDonorsData = cachedData;
    processAndRenderDonors(page);
    return;
  }

  // Fetch from Supabase if cache miss or initial load
  let query = supabaseClientApp
    .from('donors')
    .select('id, name, blood_type, contact_no, availability, atoll, island, created_at, status, last_donated, is_available, is_first_time_donor, user_id', { count: 'exact' })
    .eq('status', 'approved')
    .order('created_at', { ascending: false });

  const { data, error } = await query;

  if (error) {
    console.error('Error loading donors', error);
    statusArea.innerHTML = '<span class="empty-state">Failed to load donors. Please try again later.</span>';
    showToast('Failed to load donors', 'error');
    return;
  }

  allDonorsData = data || [];

  // Fetch donation counts for each donor
  await enrichDonorsWithDonationCounts(allDonorsData);

  setCachedDonors(allDonorsData);
  processAndRenderDonors(page);
}

// Enrich donors with donation history count for sorting
async function enrichDonorsWithDonationCounts(donors) {
  try {
    const { data: donations, error } = await supabaseClientApp
      .from('donation_history')
      .select('donor_id', { count: 'exact' });

    if (error) {
      console.error('Error loading donation counts:', error);
      return;
    }

    // Count donations per donor
    const donationCounts = {};
    if (donations) {
      donations.forEach(donation => {
        donationCounts[donation.donor_id] = (donationCounts[donation.donor_id] || 0) + 1;
      });
    }

    // Add donation count to each donor
    donors.forEach(donor => {
      donor.donation_count = donationCounts[donor.id] || 0;
    });
  } catch (err) {
    console.error('Error enriching donors:', err);
    // Gracefully continue without donation counts
    donors.forEach(donor => {
      donor.donation_count = 0;
    });
  }
}

function processAndRenderDonors(page = 1) {
  const filteredDonors = filterDonors(allDonorsData);

  const from = (page - 1) * PAGE_SIZE;
  const to = from + PAGE_SIZE;
  const paginatedDonors = filteredDonors.slice(from, to);

  totalPages = Math.max(1, Math.ceil(filteredDonors.length / PAGE_SIZE));
  currentPage = page;

  renderTableRows(paginatedDonors);
  updatePagination();
}

// Setup real-time listener for donor availability changes
async function setupRealtimeListener() {
  try {
    await ensureSupabaseClient();

    if (realtimeSubscription) {
      await realtimeSubscription.unsubscribe();
    }

    realtimeSubscription = supabaseClientApp
      .channel('donors_changes')
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'donors',
          filter: 'status=eq.approved'
        },
        (payload) => {
          const updatedDonor = payload.new;
          const donorIndex = allDonorsData.findIndex(d => d.id === updatedDonor.id);

          if (donorIndex !== -1) {
            allDonorsData[donorIndex].is_available = updatedDonor.is_available;
            allDonorsData[donorIndex].last_donated = updatedDonor.last_donated;
            const currentPage = Math.ceil(document.querySelectorAll('.donor-table tbody tr').length / PAGE_SIZE) || 1;
            processAndRenderDonors(currentPage);
          }
        }
      )
      .subscribe();
  } catch (err) {
    console.error('Error setting up realtime listener:', err);
  }
}

function cleanupRealtimeListener() {
  if (realtimeSubscription) {
    realtimeSubscription.unsubscribe().catch(err => {
      console.error('Error unsubscribing from realtime:', err);
    });
    realtimeSubscription = null;
  }
}

window.addEventListener('DOMContentLoaded', async () => {
  // Clear cache to ensure fresh data on page load
  clearDonorsCache();

  // Check if user is logged in and update header
  await checkUserSession();

  initSearchHistory();
  initContactLog();

  // Search input with debounce
  const searchInput = document.getElementById('searchInput');
  const debouncedSearch = debounceSearch(() => {
    loadDonors(1);
  }, SEARCH_DEBOUNCE);

  searchInput.addEventListener('input', () => {
    updateSearchHistory();
    debouncedSearch();
  });

  searchInput.addEventListener('blur', () => {
    setTimeout(() => {
      document.getElementById('searchHistory').innerHTML = '';
    }, 200);
  });

  searchInput.addEventListener('change', () => {
    const search = searchInput.value.trim();
    if (search && !searchHistory.includes(search)) {
      searchHistory.unshift(search);
      if (searchHistory.length > 5) searchHistory.pop();
      saveSearchHistory();
    }
  });

  // Clear search button
  const clearSearchBtn = document.getElementById('clearSearchBtn');
  if (clearSearchBtn) {
    clearSearchBtn.addEventListener('click', () => {
      searchInput.value = '';
      searchInput.focus();
      document.getElementById('searchHistory').innerHTML = '';
      loadDonors(1);
      showToast('Search cleared', 'info');
    });
  }

  // Blood type filter buttons
  document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      // Remove active class from all buttons
      document.querySelectorAll('.filter-btn').forEach(b => {
        b.classList.remove('filter-btn-active');
      });
      // Add active class to clicked button
      btn.classList.add('filter-btn-active');
      // Set filter
      currentBloodFilter = btn.getAttribute('data-filter');
      loadDonors(1);
      window.scrollTo(0, 0);
    });
  });

  loadDonors(1);

  // Setup real-time listener for donor availability changes
  setupRealtimeListener();

  // Cleanup subscriptions on page unload
  window.addEventListener('beforeunload', cleanupRealtimeListener);
  window.addEventListener('pagehide', cleanupRealtimeListener);
});

// Wait for Supabase to initialize
(async function waitForSupabaseAndInit() {
  let retries = 0;
  while (!window.supabaseClient && retries < 50) {
    await new Promise(r => setTimeout(r, 100));
    retries++;
  }
  if (window.supabaseClient) {
    supabaseClientApp = window.supabaseClient;
    console.log('App: Supabase client ready');
  }
})();
