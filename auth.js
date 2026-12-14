import { createJournalSession } from './journalApi';

const AUTH_API = 'https://api.techmageddon.com/api';

export async function authenticate(email, password) {
  let loginResponse;
  try {
    loginResponse = await fetch(`${AUTH_API}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ email, password }),
    });
  } catch {
    throw new Error('Unable to connect. Check your internet connection and try again.');
  }

  if (loginResponse.status === 401) {
    throw new Error('Incorrect email or password.');
  }
  if (loginResponse.status === 429) {
    throw new Error('Too many login attempts. Please try again later.');
  }
  if (!loginResponse.ok) {
    throw new Error('Unable to sign in right now. Please try again later.');
  }

  let login;
  try {
    login = await loginResponse.json();
  } catch {
    throw new Error('The sign-in service returned an invalid response.');
  }
  if (typeof login?.token !== 'string' || !login.token
    || typeof login?.refresh_token !== 'string' || !login.refresh_token) {
    throw new Error('The sign-in service returned an invalid response.');
  }

  let userResponse;
  try {
    userResponse = await fetch(`${AUTH_API}/me`, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${login.token}` },
    });
  } catch {
    throw new Error('Unable to connect. Check your internet connection and try again.');
  }
  if (!userResponse.ok) {
    throw new Error('Unable to verify your account. Please try again.');
  }

  let user;
  try {
    user = await userResponse.json();
  } catch {
    throw new Error('The sign-in service returned an invalid response.');
  }
  if (!Number.isSafeInteger(user?.id) || user.id <= 0) {
    throw new Error('The sign-in service returned an invalid response.');
  }
  return { id: user.id, session: createJournalSession(login.token, login.refresh_token) };
}

export async function requestRegistration(firstName, lastName, email) {
  const appKey = process.env.EXPO_PUBLIC_TECHMAGEDDON_APP_KEY;
  if (!appKey) {
    throw new Error('Account registration is not available in this version of the app.');
  }

  let response;
  try {
    response = await fetch(`${AUTH_API}/registration/client/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Api-Key': appKey },
      body: JSON.stringify({ email, firstName, lastName }),
    });
  } catch {
    throw new Error('Unable to connect. Check your internet connection and try again.');
  }

  if (response.status === 422) {
    throw new Error('Enter a valid email address and your first and last name.');
  }
  if (response.status === 429) {
    throw new Error('Too many account requests. Please wait 15 minutes before trying again.');
  }
  if (!response.ok) {
    throw new Error('We could not process your account setup. Please try again later.');
  }
}
