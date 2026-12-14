const assert = require('node:assert/strict');
const test = require('node:test');
const babel = require('@babel/core');

function loadModule(file, mocks = {}) {
  const code = babel.transformFileSync(file, { presets: ['babel-preset-expo'] }).code;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', code)((name) => {
    if (Object.hasOwn(mocks, name)) return mocks[name];
    return require(name);
  }, module, module.exports);
  return module.exports;
}

function response(status, data) {
  return { status, ok: status >= 200 && status < 300, json: async () => data };
}

test('sign-in verifies the bearer token and returns the account ID', async (t) => {
  const requests = [];
  t.mock.method(global, 'fetch', async (url, options) => {
    requests.push({ url, options });
    return requests.length === 1 ? response(200, { token: 'access-token', refresh_token: 'refresh-token' }) : response(200, { id: 42 });
  });
  const { authenticate } = loadModule('auth.js');

  const user = await authenticate('person@example.com', 'password');
  assert.equal(user.id, 42);
  assert.equal(typeof user.session.load, 'function');
  assert.equal(requests[0].url, 'https://api.techmageddon.com/api/login');
  assert.deepEqual(JSON.parse(requests[0].options.body), { email: 'person@example.com', password: 'password' });
  assert.equal(requests[1].url, 'https://api.techmageddon.com/api/me');
  assert.equal(requests[1].options.headers.Authorization, 'Bearer access-token');
});

test('sign-in rejects authentication failures and malformed responses', async (t) => {
  const { authenticate } = loadModule('auth.js');
  const fetchMock = t.mock.method(global, 'fetch', async () => response(401, {}));
  await assert.rejects(authenticate('a', 'b'), /Incorrect email or password/);
  fetchMock.mock.mockImplementation(async () => response(429, {}));
  await assert.rejects(authenticate('a', 'b'), /Too many login attempts/);
  fetchMock.mock.mockImplementation(async () => response(200, {}));
  await assert.rejects(authenticate('a', 'b'), /invalid response/);
  fetchMock.mock.mockImplementation(async (url) => url.endsWith('/login') ? response(200, { token: 'token', refresh_token: 'refresh' }) : response(200, { id: '42' }));
  await assert.rejects(authenticate('a', 'b'), /invalid response/);
  fetchMock.mock.mockImplementation(async (url) => url.endsWith('/login') ? response(200, { token: 'token', refresh_token: 'refresh' }) : response(401, {}));
  await assert.rejects(authenticate('a', 'b'), /Unable to verify your account/);
  fetchMock.mock.mockImplementation(async () => { throw new Error('offline'); });
  await assert.rejects(authenticate('a', 'b'), /Unable to connect/);
});

test('app hides journal until sign-in and returns to login on sign-out', () => {
  let user = null;
  const react = { useState: () => [user, (value) => { user = value; }], useEffect: () => {} };
  const login = () => {};
  const provider = () => {};
  const navigator = { Navigator: 'Navigator', Screen: 'Screen' };
  const { default: App } = loadModule('App.js', {
    react,
    '@react-navigation/native': { NavigationContainer: 'NavigationContainer' },
    '@react-navigation/bottom-tabs': { createBottomTabNavigator: () => navigator },
    '@react-navigation/stack': { createStackNavigator: () => navigator },
    'react-native-safe-area-context': { SafeAreaProvider: 'SafeAreaProvider' },
    '@expo/vector-icons': { Ionicons: 'Ionicons' },
    'react-native': { PermissionsAndroid: {}, Platform: { OS: 'ios' } },
    './DataContext': { DataProvider: provider },
    './HomeScreen': () => {},
    './PreferencesScreen': () => {},
    './SummaryScreen': () => {},
    './LoginScreen': login,
  });

  const loginElement = App().props.children;
  assert.equal(loginElement.type, login);
  let cleared = false;
  loginElement.props.onSignIn({ id: 7, session: { clear: () => { cleared = true; } } });
  const providerElement = App().props.children;
  assert.equal(providerElement.type, provider);
  assert.equal(providerElement.props.userId, 7);
  const tabs = providerElement.props.children.props.children;
  const preferences = tabs.props.children.find((screen) => screen.props.name === 'Preferences');
  preferences.props.children().props.onSignOut();
  assert.equal(cleared, true);
  assert.equal(App().props.children.type, login);
});
