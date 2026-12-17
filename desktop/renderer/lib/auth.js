import { call } from '../../../frontend/src/lib/api.js';

let token = null;

export const authToken = {
  get: () => token,
  clear: () => {
    token = null;
  },
};

export async function login(username, password) {
  try {
    token = (await call('POST', '/_dev/login', { body: { username, password } })).id_token;
  } catch (e) {
    if (e.status === 401) throw new Error('Wrong username or password');
    if (e instanceof TypeError) throw new Error('Can’t reach the relay. Check its address under Connection.');
    throw e;
  }
}
