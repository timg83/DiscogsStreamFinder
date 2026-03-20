const statusEl = document.getElementById('status');
const btnLogin = document.getElementById('btn-login');
const btnLogout = document.getElementById('btn-logout');

async function updateUI() {
  const response = await chrome.runtime.sendMessage({ type: 'get_auth_status' });
  if (response?.authenticated) {
    statusEl.textContent = 'Verbonden met Spotify';
    statusEl.className = 'status connected';
    btnLogin.classList.add('hidden');
    btnLogout.classList.remove('hidden');
  } else {
    statusEl.textContent = 'Niet verbonden';
    statusEl.className = 'status';
    btnLogin.classList.remove('hidden');
    btnLogout.classList.add('hidden');
  }
}

btnLogin.addEventListener('click', async () => {
  statusEl.textContent = 'Verbinding maken...';
  btnLogin.disabled = true;
  const response = await chrome.runtime.sendMessage({ type: 'login' });
  btnLogin.disabled = false;
  if (response?.success) {
    await updateUI();
  } else {
    statusEl.textContent = 'Verbinding mislukt. Probeer opnieuw.';
  }
});

btnLogout.addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'logout' });
  await updateUI();
});

updateUI();
