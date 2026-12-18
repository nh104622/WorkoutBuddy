'use strict';

const translations = {
  en: {
    title: 'Workout Buddy account', password: 'New password', confirm: 'Confirm password',
    requirements: 'Use at least 10 characters, including an uppercase letter, a lowercase letter, and a number.',
    verify: 'Verify your email address.', reset: 'Choose a new password.', verifyButton: 'Verify email',
    resetButton: 'Reset password', invalid: 'This link is invalid. Request a new email from the app.',
    mismatch: 'The passwords do not match.', failure: 'The link may have expired or the password does not meet the requirements. Try again or request a new email.',
    network: 'Unable to reach the server. Please try again.', doneVerify: 'Your email is verified. You can sign in to the app.',
    doneReset: 'Your password has been reset. You can sign in to the app.',
  },
  es: {
    title: 'Cuenta de Workout Buddy', password: 'Nueva contraseña', confirm: 'Confirmar contraseña',
    requirements: 'Usa al menos 10 caracteres, incluida una mayúscula, una minúscula y un número.',
    verify: 'Verifica tu correo electrónico.', reset: 'Elige una nueva contraseña.', verifyButton: 'Verificar correo',
    resetButton: 'Restablecer contraseña', invalid: 'Este enlace no es válido. Solicita otro correo desde la aplicación.',
    mismatch: 'Las contraseñas no coinciden.', failure: 'El enlace puede haber caducado o la contraseña no cumple los requisitos. Inténtalo de nuevo o solicita otro correo.',
    network: 'No se pudo conectar al servidor. Inténtalo de nuevo.', doneVerify: 'Tu correo está verificado. Puedes iniciar sesión en la aplicación.',
    doneReset: 'Tu contraseña se ha restablecido. Puedes iniciar sesión en la aplicación.',
  },
};

const params = new URLSearchParams(location.hash.slice(1));
history.replaceState(null, '', location.pathname);
const purpose = params.get('action');
const user = params.get('user');
const token = params.get('token');
const valid = (purpose === 'verify' || purpose === 'reset') && user && token;
const language = document.getElementById('language');
const description = document.getElementById('description');
const fields = document.getElementById('password-fields');
const submit = document.getElementById('submit');
const status = document.getElementById('status');
const password = document.getElementById('password');
const confirm = document.getElementById('confirm');
let statusKey = '';
let completed = false;

function render() {
  const text = translations[language.value];
  document.documentElement.lang = language.value;
  document.querySelectorAll('[data-text]').forEach((element) => { element.textContent = text[element.dataset.text]; });
  description.textContent = valid ? text[purpose] : text.invalid;
  fields.hidden = !valid || purpose !== 'reset' || completed;
  submit.hidden = !valid || completed;
  submit.textContent = text[purpose === 'verify' ? 'verifyButton' : 'resetButton'];
  status.textContent = statusKey ? text[statusKey] : '';
}

language.value = navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en';
language.addEventListener('change', render);
submit.addEventListener('click', async () => {
  if (purpose === 'reset' && password.value !== confirm.value) {
    statusKey = 'mismatch';
    render();
    return;
  }
  submit.disabled = true;
  try {
    const response = await fetch('/api/auth/complete-email-action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ purpose, user, token, password: purpose === 'reset' ? password.value : null }),
    });
    statusKey = response.ok ? (purpose === 'verify' ? 'doneVerify' : 'doneReset') : 'failure';
    if (response.ok) {
      completed = true;
      password.value = '';
      confirm.value = '';
    }
  } catch {
    statusKey = 'network';
  } finally {
    submit.disabled = false;
    render();
  }
});
render();
