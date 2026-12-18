import { call } from '../../../frontend/src/lib/api.js';

const REGION = /^[a-z]{2}-[a-z]+-\d$/;
const WRONG_LOGIN = 'Wrong username or password';
let token = null;

export class NewPasswordNeeded extends Error {}

export const authToken = {
  get: () => token,
  clear: () => {
    token = null;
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
  if (data.__type === 'NotAuthorizedException') throw new Error(data.message === 'Incorrect username or password.' ? WRONG_LOGIN : data.message);
  if (data.__type === 'InvalidPasswordException') throw new Error('Use at least 12 characters, with a capital letter, a small letter, a number and a symbol.');
  if (!res.ok) throw new Error(`Sign-in failed: ${data.message || `HTTP ${res.status}`}`);
  return data;
}

async function cognitoLogin({ region, client_id: ClientId }, username, PASSWORD, NEW_PASSWORD) {
  if (!REGION.test(region)) throw new Error('The relay sent an invalid sign-in address');
  const USERNAME = username.includes('@') ? username.toLowerCase() : username;
  let data = await cognito(region, 'InitiateAuth', { AuthFlow: 'USER_PASSWORD_AUTH', ClientId, AuthParameters: { USERNAME, PASSWORD } });
  if (data.ChallengeName === 'NEW_PASSWORD_REQUIRED') {
    if (!NEW_PASSWORD) throw new NewPasswordNeeded('Choose your own password to finish signing in.');
    data = await cognito(region, 'RespondToAuthChallenge', { ChallengeName: data.ChallengeName, ClientId, Session: data.Session, ChallengeResponses: { USERNAME, NEW_PASSWORD } });
  }
  if (!data.AuthenticationResult) throw new Error(`Sign-in needs an unsupported step: ${data.ChallengeName}`);
  return data.AuthenticationResult.IdToken;
}

async function localLogin(username, password) {
  try {
    return (await call('POST', '/_dev/login', { body: { username, password } })).id_token;
  } catch (e) {
    if (e.status === 401) throw new Error(WRONG_LOGIN);
    throw e;
  }
}

export async function login(username, password, newPassword) {
  try {
    const config = await call('GET', '/config');
    token = config.cognito ? await cognitoLogin(config.cognito, username, password, newPassword) : await localLogin(username, password);
  } catch (e) {
    if (e instanceof TypeError) throw new Error('Can’t reach the relay. Check its address under Connection.');
    throw e;
  }
}
