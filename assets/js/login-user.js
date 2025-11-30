document.getElementById('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();

  const emailOrMobile = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPassword').value;

  if (!emailOrMobile || !password) {
    showMessage('Please fill in all fields', 'error');
    return;
  }

  const btn = document.querySelector('.btn-login');
  const btnText = document.getElementById('btnText');
  const btnLoading = document.getElementById('btnLoading');

  btn.disabled = true;
  btnText.style.display = 'none';
  btnLoading.style.display = 'block';

  try {
    // Get fresh Supabase client each time
    const client = await getSupabaseClient();

    // Try to login with email first
    let email = emailOrMobile;

    // If input looks like a mobile number, find the email from donors table
    if (!emailOrMobile.includes('@')) {
      const { data: donors, error: donorError } = await client
        .from('donors')
        .select('id')
        .eq('contact_no', emailOrMobile)
        .limit(1);

      if (donorError || !donors || donors.length === 0) {
        showMessage('Mobile number not found. Please register first.', 'error');
        btn.disabled = false;
        btnText.style.display = 'inline';
        btnLoading.style.display = 'none';
        return;
      }

      // Get the auth user for this donor
      const { data: authData, error: authError } = await client
        .from('donors')
        .select('user_id')
        .eq('contact_no', emailOrMobile)
        .single();

      if (authError) {
        showMessage('Login failed. Please try again.', 'error');
        btn.disabled = false;
        btnText.style.display = 'inline';
        btnLoading.style.display = 'none';
        return;
      }

      // We need the email, so let's get it from auth (we'll use Supabase's API)
      // For now, we'll ask user to use email
      showMessage('Please use your email to login', 'error');
      btn.disabled = false;
      btnText.style.display = 'inline';
      btnLoading.style.display = 'none';
      return;
    }

    // Login with email and password
    const { data, error } = await client.auth.signInWithPassword({
      email: email,
      password: password
    });

    if (error) {
      showMessage('Login failed: ' + error.message, 'error');
      btn.disabled = false;
      btnText.style.display = 'inline';
      btnLoading.style.display = 'none';
      return;
    }

    if (!data.user) {
      showMessage('Login failed. Please try again.', 'error');
      btn.disabled = false;
      btnText.style.display = 'inline';
      btnLoading.style.display = 'none';
      return;
    }

    showMessage('Login successful! Redirecting...', 'success');

    setTimeout(() => {
      // Check if there's a redirect parameter
      const urlParams = new URLSearchParams(window.location.search);
      const redirect = urlParams.get('redirect');

      if (redirect) {
        // Redirect to the requested page
        window.location.href = redirect;
      } else {
        // Default redirect to profile
        window.location.href = 'profile.html';
      }
    }, 1000);
  } catch (err) {
    showMessage('Error: ' + err.message, 'error');
    btn.disabled = false;
    btnText.style.display = 'inline';
    btnLoading.style.display = 'none';
  }
});

function showMessage(message, type = 'info') {
  const messageEl = document.getElementById('loginMessage');
  messageEl.textContent = message;
  messageEl.className = 'message ' + type;
  messageEl.classList.remove('hide');

  if (type === 'success') {
    setTimeout(() => {
      messageEl.classList.add('hide');
    }, 3000);
  }
}
