import { afterEach, expect, test, vi } from 'vitest';
import { authToken, login } from './auth.js';
import { vendorApi } from './vendorApi.js';

const reply = (status, body) => new Response(JSON.stringify(body), { status });
const aws = { cognito: { region: 'ap-southeast-2', client_id: 'client123' } };

afterEach(() => {
  authToken.clear();
  vi.unstubAllGlobals();
});

function relay(onJobs, renewal) {
  const fetch = vi.fn(async (url, options) => {
    if (url.endsWith('/config')) return reply(200, aws);
    if (url.endsWith('/vendor/jobs')) return onJobs(options.headers.Authorization);
    const action = options.headers['X-Amz-Target'].split('.').pop();
    if (action === 'InitiateAuth') return reply(200, { AuthenticationResult: { IdToken: 'old', RefreshToken: 'r1', ExpiresIn: 3600 } });
    if (action === 'GetTokensFromRefreshToken') return renewal;
    return reply(200, {});
  });
  vi.stubGlobal('fetch', fetch);
}

test('a token the relay refuses early is renewed once and the request retried', async () => {
  relay((auth) => (auth === 'Bearer new' ? reply(200, { jobs: [] }) : reply(401, { message: 'Unauthorized' })), reply(200, { AuthenticationResult: { IdToken: 'new', ExpiresIn: 3600 } }));
  await login('shop', 'secret');
  expect(await vendorApi.jobs()).toEqual({ jobs: [] });
  expect(authToken.get()).toBe('new');
});

test('if renewal is refused too, the shop is signed out', async () => {
  relay(() => reply(401, { message: 'Unauthorized' }), reply(400, { __type: 'NotAuthorizedException', message: 'Refresh Token has been revoked' }));
  await login('shop', 'secret');
  await expect(vendorApi.jobs()).rejects.toMatchObject({ status: 401 });
  expect(authToken.get()).toBe(null);
});
