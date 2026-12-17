const KEY = 'zerotray.idToken';
const CLIENT_ID = import.meta.env.VITE_COGNITO_CLIENT_ID;
const REGION = import.meta.env.VITE_COGNITO_REGION;

export const authToken = {
  get: () => sessionStorage.getItem(KEY),
  set: (t) => sessionStorage.setItem(KEY, t),
  clear: () => sessionStorage.removeItem(KEY),
};

export const usingCognito = Boolean(CLIENT_ID && REGION);

export async function login(username, password, apiBase) {
  if (usingCognito) {
    const res = await fetch(`https://cognito-idp.${REGION}.amazonaws.com/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-amz-json-1.1', 'X-Amz-Target': 'AWSCognitoIdentityProviderService.InitiateAuth' },
      body: JSON.stringify({ AuthFlow: 'USER_PASSWORD_AUTH', ClientId: CLIENT_ID, AuthParameters: { USERNAME: username, PASSWORD: password } }),
      cache: 'no-store',
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Login failed');
    if (!data.AuthenticationResult) throw new Error(`Login needs a step this portal does not support: ${data.ChallengeName}`);
    authToken.set(data.AuthenticationResult.IdToken);
    return;
  }
  const res = await fetch(`${apiBase}/_dev/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
    cache: 'no-store',
  });
  const data = await res.json();
  if (!res.ok) throw new Error('Wrong username or password');
  authToken.set(data.id_token);
}
