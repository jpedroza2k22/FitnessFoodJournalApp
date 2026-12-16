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

test('preferences opens the deletion request page and reports failures', async (t) => {
  const urls = [];
  const alerts = [];
  const linking = { openURL: async (url) => { urls.push(url); } };
  const { default: PreferencesScreen } = loadModule('PreferencesScreen.js', {
    react: { useState: (value) => [value, () => {}], useEffect: () => {} },
    'react-native': {
      View: 'View', Text: 'Text', TextInput: 'TextInput', TouchableOpacity: 'TouchableOpacity',
      Image: 'Image', ScrollView: 'ScrollView', StyleSheet: { create: (styles) => styles },
      Alert: { alert: (...args) => alerts.push(args) }, Linking: linking,
    },
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
    './DataContext': { useData: () => ({ goals: { calorieGoal: 2000, proteinGoal: 100 } }) },
    'expo-constants': { expoConfig: {} },
    './assets/techmageddon_logo-black.png': 1,
  });
  const children = PreferencesScreen({}).props.children.props.children;
  const manageIndex = children.findIndex((child) => child?.props?.children?.props?.children === 'Manage Data');
  const deleteButton = children[manageIndex + 1];
  assert.equal(deleteButton.props.children.props.children, 'Request Data Deletion');
  await deleteButton.props.onPress();
  assert.deepEqual(urls, ['https://www.fitnessforthekingdom.com/data-management/']);

  linking.openURL = async () => { throw new Error('unavailable'); };
  t.mock.method(console, 'error', () => {});
  await deleteButton.props.onPress();
  assert.deepEqual(alerts, [['Unable to Open', 'Could not open the data deletion request website.']]);
});

function setAppKey(t, value) {
  const previous = process.env.EXPO_PUBLIC_TECHMAGEDDON_APP_KEY;
  process.env.EXPO_PUBLIC_TECHMAGEDDON_APP_KEY = value;
  t.after(() => {
    if (previous === undefined) delete process.env.EXPO_PUBLIC_TECHMAGEDDON_APP_KEY;
    else process.env.EXPO_PUBLIC_TECHMAGEDDON_APP_KEY = previous;
  });
}

test('registration sends names and email with the app key', async (t) => {
  setAppKey(t, 'app-key');
  const requests = [];
  t.mock.method(global, 'fetch', async (url, options) => {
    requests.push({ url, options });
    return response(202, { message: 'accepted' });
  });
  const { requestRegistration } = loadModule('auth.js');

  await requestRegistration('First', 'Last', 'person@example.com');
  assert.equal(requests[0].url, 'https://api.techmageddon.com/api/registration/client/request');
  assert.equal(requests[0].options.method, 'POST');
  assert.equal(requests[0].options.headers['X-Api-Key'], 'app-key');
  assert.deepEqual(JSON.parse(requests[0].options.body), { email: 'person@example.com', firstName: 'First', lastName: 'Last' });
});

test('registration reports missing key and API failures', async (t) => {
  setAppKey(t, '');
  const fetchMock = t.mock.method(global, 'fetch', async () => response(429, {}));
  await assert.rejects(loadModule('auth.js').requestRegistration('A', 'B', 'a@example.com'), /not available/);
  assert.equal(fetchMock.mock.callCount(), 0);

  process.env.EXPO_PUBLIC_TECHMAGEDDON_APP_KEY = 'app-key';
  const { requestRegistration } = loadModule('auth.js');
  await assert.rejects(requestRegistration('A', 'B', 'a@example.com'), /Too many account requests/);
  fetchMock.mock.mockImplementation(async () => response(422, {}));
  await assert.rejects(requestRegistration('A', 'B', 'a@example.com'), /valid email/);
  fetchMock.mock.mockImplementation(async () => response(503, {}));
  await assert.rejects(requestRegistration('A', 'B', 'a@example.com'), /could not process/);
  fetchMock.mock.mockImplementation(async () => { throw new TypeError('network'); });
  await assert.rejects(requestRegistration('A', 'B', 'a@example.com'), /Unable to connect/);
});
