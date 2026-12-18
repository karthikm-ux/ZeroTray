import { afterEach, expect, test, vi } from 'vitest';
import { authToken, login, NewPasswordNeeded } from './auth.js';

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
