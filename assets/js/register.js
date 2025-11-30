let supabaseClient = null;

(async function() {
  let retries = 0;
  while (!window.supabaseClient && retries < 50) {
    await new Promise(r => setTimeout(r, 100));
    retries++;
  }
  if (window.supabaseClient) {
    supabaseClient = window.supabaseClient;
  }
})();

let registrationData = null;

// Handle registration form submission
document.getElementById('registerForm').addEventListener('submit', async (e) => {
  e.preventDefault();

  const name = document.getElementById('registerName').value.trim();
  const mobile = document.getElementById('registerMobile').value.trim();
  const email = document.getElementById('registerEmail').value.trim();
  const password = document.getElementById('registerPassword').value;
  const bloodType = document.getElementById('registerBloodType').value;

  if (!name || !mobile || !email || !password || !bloodType) {
    showMessage('Please fill in all fields', 'error');
    return;
  }

  if (password.length < 6) {
    showMessage('Password must be at least 6 characters', 'error');
    return;
  }

  const btn = document.querySelector('.btn-register');
  const btnText = document.getElementById('btnText');
  const btnLoading = document.getElementById('btnLoading');

  btn.disabled = true;
  btnText.style.display = 'none';
  btnLoading.style.display = 'block';

  try {
    // Create the account with email/password
    const { data: authData, error: authError } = await supabaseClient.auth.signUp({
      email: email,
      password: password
    });

    if (authError) {
      showMessage('Registration failed: ' + authError.message, 'error');
      btn.disabled = false;
      btnText.style.display = 'inline';
      btnLoading.style.display = 'none';
      return;
    }

    if (!authData.user) {
      showMessage('Failed to create account', 'error');
      btn.disabled = false;
      btnText.style.display = 'inline';
      btnLoading.style.display = 'none';
      return;
    }

    // Create donor profile with pending status
    await createDonorProfile(authData.user.id, name, bloodType, mobile);

    btn.disabled = false;
    btnText.style.display = 'inline';
    btnLoading.style.display = 'none';
  } catch (err) {
    showMessage('Error: ' + err.message, 'error');
    btn.disabled = false;
    btnText.style.display = 'inline';
    btnLoading.style.display = 'none';
  }
});

// Create donor profile with pending status
async function createDonorProfile(userId, name, bloodType, mobile) {
  try {
    // Check if mobile number already exists
    const { data: existingDonor, error: checkError } = await supabaseClient
      .from('donors')
      .select('id')
      .eq('contact_no', mobile)
      .single();

    if (checkError && checkError.code !== 'PGRST116') {
      showMessage('Error checking mobile number: ' + checkError.message, 'error');
      return;
    }

    if (existingDonor) {
      // Mobile exists - update the existing donor record with user_id
      const { error: updateError } = await supabaseClient
        .from('donors')
        .update({
          user_id: userId,
          name: name,
          blood_type: bloodType,
          status: 'pending'
        })
        .eq('id', existingDonor.id);

      if (updateError) {
        showMessage('Error linking to existing donor: ' + updateError.message, 'error');
        return;
      }

      // Send Telegram notification to admin about new registration
      if (typeof sendNewRegistrationNotification === 'function') {
        sendNewRegistrationNotification(name, bloodType, mobile).catch(err => {
          console.error('Telegram notification failed (non-blocking):', err);
        });
      }

      showMessage('Account created! Awaiting admin approval. Redirecting...', 'success');
      setTimeout(() => {
        window.location.href = 'profile.html';
      }, 3000);
      return;
    }

    // Mobile doesn't exist - create new donor record with pending status
    const { error: donorError } = await supabaseClient
      .from('donors')
      .insert([
        {
          name: name,
          blood_type: bloodType,
          contact_no: mobile,
          availability: false,
          last_donated: null,
          user_id: userId,
          status: 'pending'
        }
      ]);

    if (donorError) {
      showMessage('Error creating donor profile: ' + donorError.message, 'error');
      return;
    }

    // Send Telegram notification to admin about new registration
    if (typeof sendNewRegistrationNotification === 'function') {
      sendNewRegistrationNotification(name, bloodType, mobile).catch(err => {
        console.error('Telegram notification failed (non-blocking):', err);
      });
    }

    showMessage('Account created! Awaiting admin approval. Redirecting...', 'success');
    setTimeout(() => {
      window.location.href = 'profile.html';
    }, 3000);
  } catch (err) {
    showMessage('Error: ' + err.message, 'error');
  }
}

function showMessage(message, type = 'info') {
  const messageEl = document.getElementById('registerMessage');
  messageEl.textContent = message;
  messageEl.className = 'message ' + type;
  messageEl.classList.remove('hide');

  if (type === 'success') {
    setTimeout(() => {
      messageEl.classList.add('hide');
    }, 5000);
  }
}
