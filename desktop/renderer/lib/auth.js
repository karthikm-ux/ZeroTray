import { call } from '../../../frontend/src/lib/api.js';

const REGION = /^[a-z]{2}-[a-z]+-\d$/;
const WRONG_LOGIN = 'Wrong username or password';
const PASSWORD_RULES = 'Use at least 12 characters, with a capital letter, a small letter, a number and a symbol.';
const COGNITO_ERRORS = {
  CodeMismatchException: 'That code is wrong. Check the latest email from ZeroTray.',
  ExpiredCodeException: 'That code has expired. Ask for a new one.',
  LimitExceededException: 'Too many attempts. Wait a few minutes, then try again.',
  TooManyRequestsException: 'Too many attempts. Wait a few minutes, then try again.',
  TooManyFailedAttemptsException: 'Too many attempts. Wait a few minutes, then try again.',
  InvalidPasswordException: PASSWORD_RULES,
};
const NOT_AUTHORIZED = {
  'Incorrect username or password.': WRONG_LOGIN,
  'User is disabled.': 'This shop account has been blocked. Contact the ZeroTray team.',
  'User password cannot be reset in the current state.':
    'This account has not been set up yet. Sign in with the temporary password from your welcome email. If it has expired, register again with the same email to get a new one.',
};
// Renew the 1-hour sign-in this long before it runs out, so a request never goes out with a token about to expire.
const RENEW_BEFORE_MS = 5 * 60 * 1000;
const SIGNED_OUT = 'Your sign-in has ended. Sign in again.';

// Held in memory only, never on disk: quitting the app always means signing in again.
// { id: ID token sent to the relay, refresh: Cognito refresh token (or null), expiresAt: ms, cognito: { region, client_id } }
let session = null;
let renewing = null;

export class NewPasswordNeeded extends Error {}

// The sign-in can't be renewed (it was revoked, the shop was blocked, or it ran out): the shop must sign in again.
export class SignedOut extends Error {
  constructor(message = SIGNED_OUT) {
    super(message);
    this.status = 401;
  }
}

function startSession(result, cognito) {
  session = {
    id: result.IdToken,
    refresh: result.RefreshToken ?? null,
    expiresAt: Date.now() + (result.ExpiresIn ?? 3600) * 1000,
    cognito,
  };
}

// Gets a new ID token with the refresh token. Cognito rotates the refresh token too: the newest one is kept.
async function renew() {
  const current = session;
  try {
    const { AuthenticationResult: result } = await cognito(current.cognito.region, 'GetTokensFromRefreshToken', {
      ClientId: current.cognito.client_id,
      RefreshToken: current.refresh,
    });
    if (session !== current) throw new SignedOut();
    startSession({ ...result, RefreshToken: result.RefreshToken ?? current.refresh }, current.cognito);
  } catch (e) {
    if (e instanceof TypeError) throw e; // Offline: keep the sign-in and try again on the next request.
    if (session === current) session = null;
    if (e instanceof SignedOut) throw e;
    const blocked = e.message === NOT_AUTHORIZED['User is disabled.'];
    throw new SignedOut(blocked ? e.message : SIGNED_OUT);
  }
}

export const authToken = {
  get: () => session?.id ?? null,
  // The ID token to send, renewed first when it is close to running out (or when force is set, after a 401).
  fresh: async (force = false) => {
    if (!session) throw new SignedOut();
    if (!session.refresh) {
      if (force) throw new SignedOut();
      return session.id;
    }
    if (force || Date.now() >= session.expiresAt - RENEW_BEFORE_MS) {
      renewing ??= renew().finally(() => {
        renewing = null;
      });
      try {
        await renewing;
      } catch (e) {
        // A connection hiccup while the current token is still good shouldn't stop the request.
        if (!(e instanceof TypeError) || force || !session || Date.now() >= session.expiresAt) throw e;
      }
    }
    return session.id;
  },
  // Signs out. The refresh token is also revoked at Cognito, so it is useless even if it was copied.
  clear: () => {
    const ended = session;
    session = null;
    if (ended?.refresh) {
      cognito(ended.cognito.region, 'RevokeToken', { ClientId: ended.cognito.client_id, Token: ended.refresh }).catch(() => {});
    }
  },
};

async function cognito(region, action, request) {
  const res = await fetch(`https://cognito-idp.${region}.amazonaws.com/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-amz-json-1.1', 'X-Amz-Target': `AWSCognitoIdentityProviderService.${action}` },
    body: JSON.stringify(request),
    cache: 'no-store',
    credentials: 'omit',
  });
  const data = await res.json();
  const type = data.__type?.split('#').pop();
  const fail = (message) => Object.assign(new Error(message), { type });
  if (type === 'NotAuthorizedException') throw fail(NOT_AUTHORIZED[data.message] ?? data.message);
  if (COGNITO_ERRORS[type]) throw fail(COGNITO_ERRORS[type]);
  if (!res.ok) throw fail(`Sign-in failed: ${data.message || `HTTP ${res.status}`}`);
  return data;
}

async function cognitoConfig() {
  let config;
  try {
    config = await call('GET', '/config');
  } catch (e) {
    if (e instanceof TypeError) throw new Error('No internet connection, or ZeroTray can’t be reached.');
    throw e;
  }
  if (!config.cognito) throw new Error('Password reset works only with the live ZeroTray service.');
  if (!REGION.test(config.cognito.region)) throw new Error('The relay sent an invalid sign-in address');
  return config.cognito;
}

const asUsername = (username) => (username.includes('@') ? username.trim().toLowerCase() : username.trim());

// Emails a reset code to the shop's verified address. Cognito answers the same way for unknown accounts,
// so this never reveals which emails have shops.
export async function requestPasswordReset(username) {
  const { region, client_id: ClientId } = await cognitoConfig();
  await cognito(region, 'ForgotPassword', { ClientId, Username: asUsername(username) });
}

export async function confirmPasswordReset(username, code, password) {
  const { region, client_id: ClientId } = await cognitoConfig();
  await cognito(region, 'ConfirmForgotPassword', { ClientId, Username: asUsername(username), ConfirmationCode: code.trim(), Password: password });
}

async function cognitoLogin(config, username, PASSWORD, NEW_PASSWORD) {
  const { region, client_id: ClientId } = config;
  if (!REGION.test(region)) throw new Error('The relay sent an invalid sign-in address');
  const USERNAME = username.includes('@') ? username.toLowerCase() : username;
  let data = await cognito(region, 'InitiateAuth', { AuthFlow: 'USER_PASSWORD_AUTH', ClientId, AuthParameters: { USERNAME, PASSWORD } });
  if (data.ChallengeName === 'NEW_PASSWORD_REQUIRED') {
    if (!NEW_PASSWORD) throw new NewPasswordNeeded('Choose your own password to finish signing in.');
    data = await cognito(region, 'RespondToAuthChallenge', { ChallengeName: data.ChallengeName, ClientId, Session: data.Session, ChallengeResponses: { USERNAME, NEW_PASSWORD } });
  }
  if (!data.AuthenticationResult) throw new Error(`Sign-in needs an unsupported step: ${data.ChallengeName}`);
  startSession(data.AuthenticationResult, { region, client_id: ClientId });
}

async function localLogin(username, password) {
  try {
    session = { id: (await call('POST', '/_dev/login', { body: { username, password } })).id_token, refresh: null, expiresAt: Infinity, cognito: null };
  } catch (e) {
    if (e.status === 401) throw new Error(WRONG_LOGIN);
    throw e;
  }
}

export async function login(username, password, newPassword) {
  try {
    const config = await call('GET', '/config');
    session = null;
    if (config.cognito) await cognitoLogin(config.cognito, username, password, newPassword);
    else await localLogin(username, password);
  } catch (e) {
    if (e instanceof TypeError) throw new Error('Can’t reach the relay. Check its address under Connection.');
    throw e;
  }
}
