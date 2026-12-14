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
    return requests.length === 1 ? response(200, { token: 'access-token' }) : response(200, { id: 42 });
  });
  const { authenticate } = loadModule('auth.js');

  assert.deepEqual(await authenticate('person@example.com', 'password'), { id: 42 });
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
  fetchMock.mock.mockImplementation(async (url) => url.endsWith('/login') ? response(200, { token: 'token' }) : response(200, { id: '42' }));
  await assert.rejects(authenticate('a', 'b'), /invalid response/);
  fetchMock.mock.mockImplementation(async (url) => url.endsWith('/login') ? response(200, { token: 'token' }) : response(401, {}));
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
  loginElement.props.onSignIn({ id: 7 });
  const providerElement = App().props.children;
  assert.equal(providerElement.type, provider);
  assert.equal(providerElement.props.userId, 7);
  const tabs = providerElement.props.children.props.children;
  const preferences = tabs.props.children.find((screen) => screen.props.name === 'Preferences');
  preferences.props.children().props.onSignOut();
  assert.equal(App().props.children.type, login);
});

test('journal reads, writes and replacement stay within the signed-in account', async () => {
  const records = new Map([
    ['data_2026-12-14', JSON.stringify({ foods: [{ name: 'legacy', calories: 1 }] })],
    ['user_2_data_2026-12-14', JSON.stringify({ foods: [{ name: 'other', calories: 20 }] })],
  ]);
  const storage = {
    getItem: async (key) => records.get(key) ?? null,
    setItem: async (key, value) => { records.set(key, value); },
    removeItem: async (key) => { records.delete(key); },
    getAllKeys: async () => [...records.keys()],
    multiGet: async (keys) => keys.map((key) => [key, records.get(key) ?? null]),
    multiRemove: async (keys) => keys.forEach((key) => records.delete(key)),
  };
  const react = {
    createContext: () => ({ Provider: 'Provider' }),
    useContext: () => {},
    useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
    useEffect: () => {},
  };
  const { DataProvider } = loadModule('DataContext.js', {
    react,
    '@react-native-async-storage/async-storage': storage,
  });
  const data = DataProvider({ userId: 1, children: null }).props.value;
  await data.setGoals({ calorieGoal: 123 });
  await data.replaceMacroData([{ date: '2026-12-14', foods: [{ name: 'mine', calories: 10 }] }]);
  assert.ok(records.has('user_1_goals'));
  assert.ok(records.has('user_1_data_2026-12-14'));
  assert.ok(records.has('user_2_data_2026-12-14'));
  assert.ok(records.has('data_2026-12-14'));
  assert.equal((await data.getWeeklySummary(new Date(2026, 11, 14))).calories, 10);
  await data.replaceMacroData([]);
  assert.equal(records.has('user_1_data_2026-12-14'), false);
  assert.equal(records.has('user_2_data_2026-12-14'), true);
  assert.equal(records.has('data_2026-12-14'), true);
});
