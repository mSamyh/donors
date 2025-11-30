document.getElementById('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();

  const email = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPassword').value;

  if (!email || !password) {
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

    // Check if user is admin
    const { data: adminData, error: adminError } = await client
      .from('admins')
      .select('id')
      .eq('user_id', data.user.id)
      .single();

    if (adminError || !adminData) {
      showMessage('You do not have admin privileges.', 'error');
      await client.auth.signOut();
      btn.disabled = false;
      btnText.style.display = 'inline';
      btnLoading.style.display = 'none';
      return;
    }

    showMessage('Login successful! Redirecting...', 'success');

    setTimeout(() => {
      window.location.href = 'admin.html';
    }, 2000);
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
