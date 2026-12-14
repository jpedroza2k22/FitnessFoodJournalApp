import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert } from 'react-native';

export const DEFAULT_GOALS = { calorieGoal: 2000, proteinGoal: 150, carbsGoal: 200, fatsGoal: 65, fiberGoal: 30 };

export const emptyJournal = () => ({ goals: { ...DEFAULT_GOALS }, savedFoods: [], days: [] });

const number = (value, fallback = 0) => {
  if (value === undefined || value === null) return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100000000) {
    throw new Error('Some local journal values are invalid. Your local data has not been removed.');
  }
  return parsed;
};

const normalizeFood = (food) => {
  if (typeof food?.name !== 'string' || !food.name.trim() || food.name.length > 255) {
    throw new Error('A local food has an invalid name. Your local data has not been removed.');
  }
  return {
    name: food.name.trimEnd(),
    calories: number(food.calories),
    protein: number(food.protein),
    carbs: number(food.carbs),
    fats: number(food.fats),
    fiber: number(food.fiber),
  };
};

const same = (left, right) => {
  if (left === right) return true;
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object'
    || Array.isArray(left) !== Array.isArray(right)) return false;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length
    && keys.every((key) => Object.prototype.hasOwnProperty.call(right, key) && same(left[key], right[key]));
};

const askWhichToKeep = (label) => new Promise((resolve) => {
  Alert.alert('Journal conflict', `${label} differs on this device and the server. Which version should be kept?`, [
    { text: 'Keep Server', onPress: () => resolve('server') },
    { text: 'Keep Device', onPress: () => resolve('device') },
  ], { cancelable: false });
});

export async function migrateLocalJournal(userId, session, remote, choose = askWhichToKeep) {
  const prefix = `user_${userId}_`;
  const marker = `${prefix}journal_migrated`;
  if (await AsyncStorage.getItem(marker)) return remote;

  const keys = await AsyncStorage.getAllKeys();
  const dayKeys = keys.filter((key) => key.startsWith(`${prefix}data_`));
  const entries = await AsyncStorage.multiGet([`${prefix}goals`, `${prefix}allFoods`, ...dayKeys]);
  const values = new Map(entries);
  const goalsRaw = values.get(`${prefix}goals`);
  const foodsRaw = values.get(`${prefix}allFoods`);
  if (!goalsRaw && !foodsRaw && dayKeys.length === 0) {
    await AsyncStorage.setItem(marker, '1');
    return remote;
  }

  let localGoals;
  let localFoods;
  let localDays;
  try {
    const parsedGoals = goalsRaw ? JSON.parse(goalsRaw) : null;
    if (goalsRaw && (!parsedGoals || typeof parsedGoals !== 'object' || Array.isArray(parsedGoals))) throw new Error('Invalid goals');
    localGoals = parsedGoals && Object.fromEntries(
      Object.entries(DEFAULT_GOALS).map(([key, fallback]) => [key, number(parsedGoals[key], fallback)]),
    );
    const parsedFoods = foodsRaw ? JSON.parse(foodsRaw) : [];
    if (!Array.isArray(parsedFoods)) throw new Error('Invalid foods');
    localFoods = parsedFoods.map(normalizeFood);
    localDays = dayKeys.map((key) => {
      const parsed = JSON.parse(values.get(key));
      if (!parsed || !Array.isArray(parsed.foods)) throw new Error('Invalid day');
      return {
        date: key.slice(`${prefix}data_`.length),
        foods: parsed.foods.map(normalizeFood),
        caloriesBurned: number(parsed.caloriesBurned),
      };
    });
    const foodsByName = new Map(localFoods.map((food) => [food.name.trim().toLowerCase(), food]));
    localDays.forEach((day) => day.foods.forEach((food) => foodsByName.set(food.name.trim().toLowerCase(), food)));
    localFoods = [...foodsByName.values()];
  } catch {
    throw new Error('Could not read the local journal for migration. Your local data has not been removed.');
  }

  const journal = remote.journal ? {
    goals: { ...remote.journal.goals },
    savedFoods: [...remote.journal.savedFoods],
    days: [...remote.journal.days],
  } : emptyJournal();

  if (localGoals) {
    if (!remote.journal || same(journal.goals, localGoals) || await choose('Goals') === 'device') {
      journal.goals = localGoals;
    }
  }
  for (const food of localFoods) {
    const index = journal.savedFoods.findIndex((item) => item.name.trim().toLowerCase() === food.name.trim().toLowerCase());
    if (index < 0) journal.savedFoods.push(food);
    else if (!same(journal.savedFoods[index], food) && await choose(`Saved food "${food.name}"`) === 'device') journal.savedFoods[index] = food;
  }
  for (const day of localDays) {
    const index = journal.days.findIndex((item) => item.date === day.date);
    if (index < 0) journal.days.push(day);
    else if (!same(journal.days[index], day) && await choose(`Journal for ${day.date}`) === 'device') journal.days[index] = day;
  }

  const result = remote.journal && same(remote.journal, journal)
    ? remote
    : await session.save(remote.version, journal);
  await AsyncStorage.setItem(marker, '1');
  return result;
}
