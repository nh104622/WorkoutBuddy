'use strict';

const translations = {
  en: {
    title: 'Delete your Workout Buddy account',
    description: 'This permanently deletes your account, synced fitness data, and sign-in sessions from the active server database. It cannot erase data on your devices. Backups may retain copies until they expire.',
    instructions: 'Enter your account email and password. If a response is interrupted, keep this tab open or refresh it to check the request.',
    email: 'Email', password: 'Password', delete: 'Delete account', check: 'Check previous request',
    verify: 'Resend verification email', reset: 'Forgot password?',
    emailSent: 'If the account is eligible, an email has been sent. Check your inbox and spam folder.',
    emailRequired: 'Enter a valid email address.',
    confirm: 'Permanently delete your Workout Buddy account and synced data?',
    success: 'Your account and its synced data were deleted.',
    pending: 'Deletion could not be confirmed. Retry or check this request later. Do not assume it failed.',
    invalid: 'Enter a valid email and password.',
    login: 'Sign-in failed. Check your credentials and verify your email, or request a new email below.',
    other: 'This request belongs to a different account. Use the original account to retry.',
    unavailable: 'Unable to reach the server. Your request was not confirmed.',
    storage: 'Browser storage is unavailable or invalid. A previous request cannot be checked here, and no new deletion will be requested.',
    previous: 'A previous request has not been confirmed. Check it or retry with the same account.',
  },
  es: {
    title: 'Eliminar tu cuenta de Workout Buddy',
    description: 'Esto elimina permanentemente tu cuenta, los datos de actividad sincronizados y las sesiones de la base de datos activa del servidor. No borra los datos de tus dispositivos. Las copias de seguridad pueden conservar datos hasta que caduquen.',
    instructions: 'Introduce el correo y la contraseña de tu cuenta. Si se interrumpe la respuesta, mantén esta pestaña abierta o actualízala para comprobar la solicitud.',
    email: 'Correo electrónico', password: 'Contraseña', delete: 'Eliminar cuenta', check: 'Comprobar solicitud anterior',
    verify: 'Reenviar correo de verificación', reset: '¿Olvidaste tu contraseña?',
    emailSent: 'Si la cuenta cumple los requisitos, se ha enviado un correo. Revisa tu bandeja de entrada y correo no deseado.',
    emailRequired: 'Introduce un correo electrónico válido.',
    confirm: '¿Eliminar permanentemente tu cuenta de Workout Buddy y los datos sincronizados?',
    success: 'Se eliminaron tu cuenta y sus datos sincronizados.',
    pending: 'No se pudo confirmar la eliminación. Reintenta o comprueba esta solicitud más tarde. No supongas que falló.',
    invalid: 'Introduce un correo y contraseña válidos.',
    login: 'No se pudo iniciar sesión. Comprueba tus credenciales y verifica tu correo, o solicita otro correo abajo.',
    other: 'Esta solicitud pertenece a otra cuenta. Utiliza la cuenta original para reintentar.',
    unavailable: 'No se pudo conectar al servidor. Tu solicitud no se ha confirmado.',
    storage: 'El almacenamiento del navegador no está disponible o no es válido. No se puede comprobar aquí una solicitud anterior ni se solicitará una eliminación nueva.',
    previous: 'Una solicitud anterior no se ha confirmado. Compruébala o reinténtala con la misma cuenta.',
  },
};

const storageKey = 'workoutbuddy.deletion-request';
const language = document.getElementById('language');
const email = document.getElementById('email');
const password = document.getElementById('password');
const submit = document.getElementById('submit');
const check = document.getElementById('check');
const verify = document.getElementById('verify');
const reset = document.getElementById('reset');
const status = document.getElementById('status');
let message = '';
let pending = null;
let storageAvailable = true;

function render() {
  const text = translations[language.value];
  document.documentElement.lang = language.value;
  document.title = text.title;
  document.querySelectorAll('[data-text]').forEach((element) => {
    element.textContent = text[element.dataset.text];
  });
  check.hidden = !pending;
  status.textContent = message ? text[message] : '';
}

function setBusy(busy) {
  submit.disabled = busy || !storageAvailable;
  check.disabled = busy;
  verify.disabled = busy;
  reset.disabled = busy;
}

function savePending(value) {
  sessionStorage.setItem(storageKey, JSON.stringify(value));
  pending = value;
}

function clearPending() {
  sessionStorage.removeItem(storageKey);
  pending = null;
}

async function confirmed() {
  const response = await fetch('/api/account/deletion-status', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ receipt: pending.receipt }), cache: 'no-store',
  });
  if (response.status === 204) return true;
  if (response.status === 404) return false;
  throw new Error('Status unavailable');
}

async function checkPrevious() {
  if (!pending) return false;
  if (await confirmed()) {
    clearPending();
    message = 'success';
    return true;
  }
  message = 'pending';
  return false;
}

try {
  const stored = sessionStorage.getItem(storageKey);
  if (stored) {
    const value = JSON.parse(stored);
    if (typeof value.userId !== 'string' || !value.userId || !/^[0-9A-F]{64}$/.test(value.receipt)) {
      throw new Error('Invalid stored deletion request');
    }
    pending = value;
    message = 'previous';
  }
} catch {
  storageAvailable = false;
  message = 'storage';
  setBusy(false);
}

language.value = navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en';
language.addEventListener('change', render);
for (const [button, purpose] of [[verify, 'verify'], [reset, 'reset']]) {
  button.addEventListener('click', async () => {
    if (!email.checkValidity()) {
      message = 'emailRequired';
      render();
      return;
    }
    setBusy(true);
    try {
      const response = await fetch('/api/auth/request-email', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.value.trim(), purpose }), cache: 'no-store',
      });
      if (!response.ok) throw new Error('Email request unavailable');
      message = 'emailSent';
    } catch {
      message = 'unavailable';
    } finally {
      setBusy(false);
      render();
    }
  });
}
check.addEventListener('click', async () => {
  setBusy(true);
  try {
    await checkPrevious();
  } catch {
    message = 'unavailable';
  } finally {
    setBusy(false);
    render();
  }
});

submit.addEventListener('click', async () => {
  if (!email.checkValidity() || !password.value) {
    message = 'invalid';
    render();
    return;
  }
  if (!window.confirm(translations[language.value].confirm)) return;
  setBusy(true);
  try {
    if (pending && await checkPrevious()) return;
    const login = await fetch('/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.value.trim(), password: password.value }), cache: 'no-store',
    });
    if (login.status === 401) {
      message = 'login';
      return;
    }
    if (!login.ok) throw new Error('Sign-in unavailable');
    const account = await login.json();
    if (typeof account.userId !== 'string' || !account.userId || typeof account.accessToken !== 'string') {
      throw new Error('Invalid authentication response');
    }
    if (pending && pending.userId !== account.userId) {
      message = 'other';
      return;
    }
    if (!pending) {
      const bytes = crypto.getRandomValues(new Uint8Array(32));
      const receipt = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
      try {
        savePending({ userId: account.userId, receipt });
      } catch {
        message = 'storage';
        return;
      }
    }
    const response = await fetch('/api/account/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${account.accessToken}` },
      body: JSON.stringify({ password: password.value, receipt: pending.receipt }), cache: 'no-store',
    });
    if (response.status === 204) {
      clearPending();
      message = 'success';
    } else {
      await checkPrevious();
    }
  } catch {
    message = pending ? 'pending' : 'unavailable';
  } finally {
    password.value = '';
    setBusy(false);
    render();
  }
});

render();
