'use strict';

document.addEventListener('DOMContentLoaded', () => {
  const { api, toast } = window.Khalo;
  const params = new URLSearchParams(window.location.search);
  const nextUrl = params.get('next');
  const form = document.getElementById('loginForm');
  const errBox = document.getElementById('loginError');
  const btn = document.getElementById('loginBtn');
  const pwInput = document.getElementById('passwordInput');
  const togglePw = document.getElementById('togglePwBtn');
  if (togglePw && pwInput) {
    togglePw.addEventListener('click', () => {
      const show = pwInput.type === 'password';
      pwInput.type = show ? 'text' : 'password';
      togglePw.textContent = show ? 'Hide' : 'Show';
    });
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errBox.classList.add('hidden');
    btn.disabled = true;
    btn.textContent = 'Signing in...';
    try {
      const email = document.getElementById('emailInput').value.trim();
      const password = document.getElementById('passwordInput').value;
      const res = await api('/api/auth/login', {
        method: 'POST',
        body: { email, password },
      });
      toast(`Welcome, ${res.user.name}!`, 'success');
      if (nextUrl && nextUrl.startsWith('/') && !nextUrl.startsWith('//')) {
        window.location.href = nextUrl;
      } else if (res.user.role === 'admin') {
        window.location.href = '/admin';
      } else if (res.user.role === 'kitchen') {
        window.location.href = '/kitchen';
      } else {
        window.location.href = '/staff';
      }
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
      btn.disabled = false;
      btn.textContent = 'Sign In';
    }
  });
});
