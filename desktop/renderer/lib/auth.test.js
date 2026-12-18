import { afterEach, expect, test, vi } from 'vitest';
import { authToken, confirmPasswordReset, login, NewPasswordNeeded, requestPasswordReset } from './auth.js';

const reply = (status, body) => new Response(JSON.stringify(body), { status });
const aws = { cognito: { region: 'ap-southeast-2', client_id: 'client123' } };

function server(config, signIn) {
  const fetch = vi.fn(async (url) => (url.endsWith('/config') ? reply(200, config) : signIn));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

afterEach(() => {
  authToken.clear();
  vi.unstubAllGlobals();
});

test('on AWS the password goes only to Cognito', async () => {
  const fetch = server(aws, reply(200, { AuthenticationResult: { IdToken: 'jwt' } }));
  await login('shop', 'secret');
  expect(authToken.get()).toBe('jwt');
  const withPassword = fetch.mock.calls.filter(([, options]) => options.body?.includes('secret'));
  expect(withPassword.map(([url]) => url)).toEqual(['https://cognito-idp.ap-southeast-2.amazonaws.com/']);
});

test('a local relay signs in with its own login', async () => {
  server({ cognito: null }, reply(200, { id_token: 'local' }));
  await login('shop', 'secret');
  expect(authToken.get()).toBe('local');
});

test('a wrong password is explained in both places', async () => {
  server(aws, reply(400, { __type: 'NotAuthorizedException', message: 'Incorrect username or password.' }));
  await expect(login('shop', 'bad')).rejects.toThrow('Wrong username or password');
  server({ cognito: null }, reply(401, { error: 'invalid_credentials' }));
  await expect(login('shop', 'bad')).rejects.toThrow('Wrong username or password');
  expect(authToken.get()).toBe(null);
});

test('a temporary password must be replaced before signing in', async () => {
  const challenge = { ChallengeName: 'NEW_PASSWORD_REQUIRED', Session: 's1' };
  const fetch = vi.fn(async (url, options) => {
    if (url.endsWith('/config')) return reply(200, aws);
    return options.headers['X-Amz-Target'].endsWith('InitiateAuth') ? reply(200, challenge) : reply(200, { AuthenticationResult: { IdToken: 'jwt' } });
  });
  vi.stubGlobal('fetch', fetch);
  await expect(login('Anna@Example.com', 'temp')).rejects.toThrow(NewPasswordNeeded);
  expect(authToken.get()).toBe(null);
  await login('Anna@Example.com', 'temp', 'My-own-pass-1');
  expect(authToken.get()).toBe('jwt');
  expect(JSON.parse(fetch.mock.calls.at(-1)[1].body)).toMatchObject({ Session: 's1', ChallengeResponses: { USERNAME: 'anna@example.com', NEW_PASSWORD: 'My-own-pass-1' } });
});

test('a relay cannot redirect the password to another site', async () => {
  const fetch = server({ cognito: { region: 'evil.example/#', client_id: 'x' } }, reply(200, {}));
  await expect(login('shop', 'secret')).rejects.toThrow('invalid sign-in address');
  expect(fetch).toHaveBeenCalledTimes(1);
});

const target = (call) => call[1].headers['X-Amz-Target'].split('.').pop();

test('a forgotten password is reset with an emailed code, through Cognito only', async () => {
  const fetch = vi.fn(async (url) => reply(200, url.endsWith('/config') ? aws : {}));
  vi.stubGlobal('fetch', fetch);
  await requestPasswordReset(' Anna@Example.com ');
  await confirmPasswordReset('Anna@Example.com', ' 123456 ', 'My-new-pass-1');
  const steps = fetch.mock.calls.filter(([url]) => url.startsWith('https://cognito-idp.ap-southeast-2.amazonaws.com/'));
  expect(steps.map(target)).toEqual(['ForgotPassword', 'ConfirmForgotPassword']);
  expect(JSON.parse(steps[1][1].body)).toEqual({ ClientId: 'client123', Username: 'anna@example.com', ConfirmationCode: '123456', Password: 'My-new-pass-1' });
});

test('reset problems are explained in plain words', async () => {
  server(aws, reply(400, { __type: 'CodeMismatchException', message: 'Invalid verification code provided, please try again.' }));
  await expect(confirmPasswordReset('a@b.co', '000000', 'My-new-pass-1')).rejects.toThrow('That code is wrong');
  server(aws, reply(400, { __type: 'ExpiredCodeException', message: 'Invalid code provided, please request a code again.' }));
  await expect(confirmPasswordReset('a@b.co', '000000', 'My-new-pass-1')).rejects.toThrow('That code has expired');
  server(aws, reply(400, { __type: 'NotAuthorizedException', message: 'User password cannot be reset in the current state.' }));
  await expect(requestPasswordReset('a@b.co')).rejects.toThrow('temporary password from your welcome email');
});

test('a blocked shop is told so at sign-in', async () => {
  server(aws, reply(400, { __type: 'NotAuthorizedException', message: 'User is disabled.' }));
  await expect(login('shop', 'secret')).rejects.toThrow('has been blocked');
});

test('password reset needs the live service', async () => {
  server({ cognito: null }, reply(200, {}));
  await expect(requestPasswordReset('a@b.co')).rejects.toThrow('only with the live ZeroTray service');
});

// Fakes Cognito: answers each action with what `answers` gives for it (a function of the request, or a reply).
function cognitoFake(answers) {
  const fetch = vi.fn(async (url, options) => {
    if (url.endsWith('/config')) return reply(200, aws);
    const action = target([url, options]);
    const answer = answers[action];
    return typeof answer === 'function' ? answer(JSON.parse(options.body)) : answer;
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

const signedIn = { AuthenticationResult: { IdToken: 'id-1', RefreshToken: 'refresh-1', ExpiresIn: 3600 } };

test('the 1-hour sign-in renews itself before it runs out, keeping the newest refresh token', async () => {
  vi.useFakeTimers({ now: 0, toFake: ['Date'] });
  let n = 1;
  const fetch = cognitoFake({
    InitiateAuth: reply(200, signedIn),
    GetTokensFromRefreshToken: (body) => reply(200, { AuthenticationResult: { IdToken: `id-${++n}`, RefreshToken: `refresh-${n}`, ExpiresIn: 3600, seen: body.RefreshToken } }),
  });
  await login('shop', 'secret');
  expect(await authToken.fresh()).toBe('id-1');
  vi.setSystemTime(54 * 60 * 1000);
  expect(await authToken.fresh()).toBe('id-1');
  vi.setSystemTime(56 * 60 * 1000);
  const [a, b] = await Promise.all([authToken.fresh(), authToken.fresh()]);
  expect([a, b]).toEqual(['id-2', 'id-2']);
  vi.setSystemTime(112 * 60 * 1000);
  expect(await authToken.fresh()).toBe('id-3');
  const renewals = fetch.mock.calls.filter((c) => c[1]?.headers?.['X-Amz-Target']?.endsWith('GetTokensFromRefreshToken'));
  expect(renewals.map((c) => JSON.parse(c[1].body).RefreshToken)).toEqual(['refresh-1', 'refresh-2']);
  vi.useRealTimers();
});

test('a revoked or blocked sign-in signs the shop out', async () => {
  cognitoFake({ InitiateAuth: reply(200, signedIn), GetTokensFromRefreshToken: reply(400, { __type: 'NotAuthorizedException', message: 'Refresh Token has been revoked' }) });
  await login('shop', 'secret');
  await expect(authToken.fresh(true)).rejects.toMatchObject({ status: 401, message: 'Your sign-in has ended. Sign in again.' });
  expect(authToken.get()).toBe(null);
  cognitoFake({ InitiateAuth: reply(200, signedIn), GetTokensFromRefreshToken: reply(400, { __type: 'NotAuthorizedException', message: 'User is disabled.' }) });
  await login('shop', 'secret');
  await expect(authToken.fresh(true)).rejects.toThrow('has been blocked');
});

test('being briefly offline does not sign the shop out while its token is still good', async () => {
  vi.useFakeTimers({ now: 0, toFake: ['Date'] });
  cognitoFake({ InitiateAuth: reply(200, signedIn) });
  await login('shop', 'secret');
  vi.stubGlobal('fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  vi.setSystemTime(57 * 60 * 1000);
  expect(await authToken.fresh()).toBe('id-1');
  vi.setSystemTime(61 * 60 * 1000);
  await expect(authToken.fresh()).rejects.toThrow(TypeError);
  expect(authToken.get()).toBe('id-1');
  vi.useRealTimers();
});

test('signing out revokes the refresh token at Cognito', async () => {
  const fetch = cognitoFake({ InitiateAuth: reply(200, signedIn), RevokeToken: reply(200, {}) });
  await login('shop', 'secret');
  authToken.clear();
  expect(authToken.get()).toBe(null);
  const revoke = fetch.mock.calls.find((c) => c[1]?.headers?.['X-Amz-Target']?.endsWith('RevokeToken'));
  expect(JSON.parse(revoke[1].body)).toEqual({ ClientId: 'client123', Token: 'refresh-1' });
  await expect(authToken.fresh()).rejects.toMatchObject({ status: 401 });
});
