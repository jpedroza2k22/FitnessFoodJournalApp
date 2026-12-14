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

test('concurrent expired requests share a token refresh and retry with the rotated token', async (t) => {
  let refreshes = 0;
  const authorization = [];
  t.mock.method(global, 'fetch', async (url, options) => {
    if (url.endsWith('/token/refresh')) {
      refreshes += 1;
      assert.deepEqual(JSON.parse(options.body), { refresh_token: 'old-refresh' });
      return response(200, { token: 'new-token', refresh_token: 'new-refresh' });
    }
    authorization.push(options.headers.Authorization);
    return options.headers.Authorization === 'Bearer old-token'
      ? response(401, {})
      : response(200, { version: 0, journal: null });
  });
  const { createJournalSession } = loadModule('journalApi.js');
  const session = createJournalSession('old-token', 'old-refresh');
  await Promise.all([session.load(), session.load()]);
  assert.equal(refreshes, 1);
  assert.equal(authorization.filter((value) => value === 'Bearer new-token').length, 2);
  session.clear();
  await assert.rejects(session.load(), /session has ended/);
});

test('failed saves and stale versions are reported, not treated as success', async (t) => {
  const fetchMock = t.mock.method(global, 'fetch', async () => response(409, {}));
  const { createJournalSession } = loadModule('journalApi.js');
  const session = createJournalSession('token', 'refresh');
  await assert.rejects(session.save(1, {}), (error) => error.code === 'CONFLICT');
  fetchMock.mock.mockImplementation(async () => { throw new Error('offline'); });
  await assert.rejects(session.save(1, {}), /Unable to connect/);
  fetchMock.mock.mockImplementation(async () => response(500, {}));
  await assert.rejects(session.load(), /HTTP 500/);
});

function storageFor(records) {
  return {
    getItem: async (key) => records.get(key) ?? null,
    setItem: async (key, value) => { records.set(key, value); },
    getAllKeys: async () => [...records.keys()],
    multiGet: async (keys) => keys.map((key) => [key, records.get(key) ?? null]),
  };
}

test('migration asks for conflicts, merges other dates, and preserves local and other accounts', async () => {
  const food = (name, calories) => ({ name, calories, protein: 0, carbs: 0, fats: 0, fiber: 0 });
  const localDay = { foods: [food('Apple', 10)], caloriesBurned: 2 };
  const records = new Map([
    ['user_1_data_2026-12-14', JSON.stringify(localDay)],
    ['user_1_data_2026-12-15', JSON.stringify({ foods: [food('Pear', 20)], caloriesBurned: 0 })],
    ['user_2_data_2026-12-15', JSON.stringify({ foods: [food('Private', 9)], caloriesBurned: 0 })],
    ['data_2026-12-15', 'legacy'],
  ]);
  const { migrateLocalJournal, emptyJournal } = loadModule('journalMigration.js', {
    '@react-native-async-storage/async-storage': storageFor(records),
    'react-native': { Alert: {} },
  });
  const remoteJournal = emptyJournal();
  remoteJournal.days = [{ date: '2026-12-14', foods: [food('Remote', 30)], caloriesBurned: 0 }];
  const prompts = [];
  let saved;
  const result = await migrateLocalJournal(1, {
    save: async (version, journal) => { saved = { version, journal }; return { version: 2, journal }; },
  }, { version: 1, journal: remoteJournal }, async (label) => { prompts.push(label); return 'device'; });
  assert.deepEqual(prompts, ['Journal for 2026-12-14']);
  assert.equal(saved.version, 1);
  assert.deepEqual(result.journal.days[0].foods, localDay.foods);
  assert.equal(result.journal.days[1].date, '2026-12-15');
  assert.deepEqual(result.journal.savedFoods.map((item) => item.name), ['Apple', 'Pear']);
  assert.equal(records.get('user_1_journal_migrated'), '1');
  assert.equal(records.get('user_1_data_2026-12-14'), JSON.stringify(localDay));
  assert.ok(records.has('user_2_data_2026-12-15'));
  assert.ok(records.has('data_2026-12-15'));
});

test('failed migration does not mark or delete local data', async () => {
  const records = new Map([['user_1_data_2026-12-14', JSON.stringify({ foods: [], caloriesBurned: 3 })]]);
  const { migrateLocalJournal } = loadModule('journalMigration.js', {
    '@react-native-async-storage/async-storage': storageFor(records),
    'react-native': { Alert: {} },
  });
  await assert.rejects(migrateLocalJournal(1, {
    save: async () => { throw new Error('offline'); },
  }, { version: 0, journal: null }), /offline/);
  assert.equal(records.has('user_1_journal_migrated'), false);
  assert.ok(records.has('user_1_data_2026-12-14'));
});

test('migration can retain server data when the user chooses it', async () => {
  const records = new Map([
    ['user_1_data_2026-12-14', JSON.stringify({ foods: [], caloriesBurned: 5 })],
  ]);
  const { migrateLocalJournal, emptyJournal } = loadModule('journalMigration.js', {
    '@react-native-async-storage/async-storage': storageFor(records),
    'react-native': { Alert: {} },
  });
  const journal = emptyJournal();
  journal.days = [{ date: '2026-12-14', foods: [], caloriesBurned: 8 }];
  const result = await migrateLocalJournal(1, {
    save: async () => { throw new Error('Unchanged server journal should not be saved'); },
  }, { version: 3, journal }, async () => 'server');
  assert.equal(result.journal.days[0].caloriesBurned, 8);
  assert.equal(records.get('user_1_journal_migrated'), '1');
});

test('migration treats reordered server fields as the same data', async () => {
  const records = new Map([
    ['user_1_data_2026-12-14', JSON.stringify({ foods: [], caloriesBurned: 5 })],
  ]);
  const { migrateLocalJournal, emptyJournal } = loadModule('journalMigration.js', {
    '@react-native-async-storage/async-storage': storageFor(records),
    'react-native': { Alert: {} },
  });
  const journal = emptyJournal();
  journal.days = [{ caloriesBurned: 5, foods: [], date: '2026-12-14' }];
  const remote = { version: 3, journal };
  const result = await migrateLocalJournal(1, {
    save: async () => { throw new Error('Unchanged server journal should not be saved'); },
  }, remote, async () => { throw new Error('Equal values must not conflict'); });
  assert.equal(result, remote);
});

test('journal mutations update displayed data only after the server confirms the save', async () => {
  const initial = {
    goals: { calorieGoal: 2000, proteinGoal: 150, carbsGoal: 200, fatsGoal: 65, fiberGoal: 30 },
    savedFoods: [], days: [],
  };
  const states = [];
  let stateIndex = 0;
  let effect;
  const react = {
    createContext: () => ({ Provider: 'Provider' }),
    useContext: () => {},
    useState: (initialState) => {
      const index = stateIndex++;
      if (!(index in states)) states[index] = typeof initialState === 'function' ? initialState() : initialState;
      return [states[index], (value) => { states[index] = value; }];
    },
    useRef: (initialValue) => {
      const index = stateIndex++;
      if (!(index in states)) states[index] = { current: initialValue };
      return states[index];
    },
    useCallback: (callback) => callback,
    useEffect: (callback) => { if (!effect) effect = callback; },
  };
  const alerts = [];
  let rejectSave = false;
  let serverJournal = initial;
  const session = {
    load: async () => ({ version: 1, journal: serverJournal }),
    save: async (version, journal) => {
      if (rejectSave) throw new Error('offline');
      return { version: version + 1, journal };
    },
  };
  const { DataProvider } = loadModule('DataContext.js', {
    react,
    'react-native': {
      ActivityIndicator: 'ActivityIndicator', Alert: { alert: (...args) => alerts.push(args) },
      StyleSheet: { create: (styles) => styles, absoluteFillObject: {} },
      Text: 'Text', TouchableOpacity: 'TouchableOpacity', View: 'View',
    },
    './journalMigration': { emptyJournal: () => initial, migrateLocalJournal: async (_id, _session, remote) => remote },
  });
  const render = () => { stateIndex = 0; return DataProvider({ userId: 1, session, onSignOut() {}, children: null }); };
  render();
  effect();
  await new Promise((resolve) => setImmediate(resolve));
  let data = render().props.value;
  assert.deepEqual(data.foods, []);
  const food = { name: 'Apple', calories: 10, protein: 1, carbs: 2, fats: 0, fiber: 0 };
  assert.equal(await data.addFood(food), true);
  data = render().props.value;
  assert.deepEqual(data.foods, [food]);
  rejectSave = true;
  assert.equal(await data.removeFood(0), false);
  data = render().props.value;
  assert.deepEqual(data.foods, [food]);
  assert.match(alerts[0][1], /offline/);
  serverJournal = {
    ...initial,
    days: [{ date: data.currentDate, foods: [food], caloriesBurned: 4 }],
  };
  assert.equal(await data.refreshJournal(), true);
  assert.equal((await data.getWeeklySummary(new Date())).caloriesBurned, 4);
});
