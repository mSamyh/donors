// Donor Ranking Badges - Small badges for top 3 donors on avatar
let supabaseClient = null;
let leaderboardData = null;

// Get top 3 donors by donation count
async function getTopDonorsAggregated() {
  try {
    if (!supabaseClient) {
      supabaseClient = await getSupabaseClient();
    }

    // Get all donors with their donation counts
    const { data: allDonors, error: donorsError } = await supabaseClient
      .from('donors')
      .select('id, name, blood_type');

    if (donorsError) {
      console.error('Error fetching donors:', donorsError);
      return null;
    }

    if (!allDonors || allDonors.length === 0) {
      return null;
    }

    // Get all donation history records
    const { data: donationHistory, error: historyError } = await supabaseClient
      .from('donation_history')
      .select('donor_id');

    if (historyError) {
      console.error('Error fetching donation history:', historyError);
      return null;
    }

    // Count donations per donor
    const donationCounts = {};
    (donationHistory || []).forEach(record => {
      donationCounts[record.donor_id] = (donationCounts[record.donor_id] || 0) + 1;
    });

    // Add donation count to donors and sort
    const donorsWithCounts = allDonors.map(donor => ({
      id: donor.id,
      name: donor.name,
      blood_type: donor.blood_type,
      donation_count: donationCounts[donor.id] || 0
    }));

    donorsWithCounts.sort((a, b) => b.donation_count - a.donation_count);

    // Get top 3 with rank
    const topDonors = donorsWithCounts.slice(0, 3).map((donor, index) => ({
      rank: index + 1,
      ...donor
    }));

    leaderboardData = topDonors;
    console.log('✅ Top 3 donors loaded for badges:', topDonors);
    return topDonors;
  } catch (err) {
    console.error('Exception in getTopDonorsAggregated:', err);
    return null;
  }
}

// Add ranking badge to donor avatar (for use in donor list items)
function getRankingBadge(donorId) {
  if (!leaderboardData) return '';

  const donor = leaderboardData.find(d => d.id === donorId);
  if (!donor) return '';

  const badges = ['🥇', '🥈', '🥉'];
  return `<span class="rank-badge rank-${donor.rank}">${badges[donor.rank - 1]}</span>`;
}

// Check if donor is in top 3
function isTopDonor(donorId) {
  if (!leaderboardData) return false;
  return leaderboardData.some(d => d.id === donorId);
}

// Get donor rank (1, 2, 3, or null)
function getDonorRank(donorId) {
  if (!leaderboardData) return null;
  const donor = leaderboardData.find(d => d.id === donorId);
  return donor ? donor.rank : null;
}

// Initialize badge data on page load
document.addEventListener('DOMContentLoaded', async () => {
  try {
    console.log('Initializing donor ranking badges...');

    // Wait for Supabase client to be available
    let retries = 0;
    while (!window.supabaseClient && retries < 50) {
      await new Promise(r => setTimeout(r, 100));
      retries++;
    }

    if (window.supabaseClient) {
      supabaseClient = window.supabaseClient;
    } else {
      supabaseClient = await getSupabaseClient();
    }

    const topDonors = await getTopDonorsAggregated();
    if (topDonors) {
      console.log('✅ Ranking badges initialized');
    } else {
      console.warn('⚠️ Could not load ranking badge data');
    }
  } catch (err) {
    console.error('❌ Error initializing ranking badges:', err);
  }
});

// Export functions for use in other files
window.leaderboardFunctions = {
  getTopDonors,
  getTopDonorsAggregated,
  getRankingBadge,
  isTopDonor,
  getDonorRank,
  renderLeaderboard,
  getLeaderboardData: () => leaderboardData
};
