import React, { createContext, useContext, useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const DataContext = createContext();

export const useData = () => useContext(DataContext);

export const DataProvider = ({ children, userId }) => {
  const storageKey = (key) => `user_${userId}_${key}`;
  const dataPrefix = storageKey('data_');
  const [goals, setGoals] = useState({ calorieGoal: 2000, proteinGoal: 150, carbsGoal: 200, fatsGoal: 65, fiberGoal: 30 });
  const [currentDate, setCurrentDate] = useState(() => {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  });
  const [foods, setFoods] = useState([]);
  const [allFoodNames, setAllFoodNames] = useState([]);  const [caloriesBurned, setCaloriesBurned] = useState(0);  const [allFoods, setAllFoods] = useState([]);

  const normalizeNameForStorage = (name) => {
    if (typeof name !== 'string') {
      return '';
    }

    return name.replace(/\s+$/g, '');
  };

  const normalizeFoodForStorage = (food) => ({
    ...food,
    name: normalizeNameForStorage(food?.name),
  });

  const normalizeMacroValue = (value) => Number(value || 0);
  const normalizeFoodName = (name) => normalizeNameForStorage(name).trim().toLowerCase();

  const hasMacroOrCalorieChanges = (existingFood, incomingFood) => {
    return (
      normalizeMacroValue(existingFood?.calories) !== normalizeMacroValue(incomingFood?.calories) ||
      normalizeMacroValue(existingFood?.protein) !== normalizeMacroValue(incomingFood?.protein) ||
      normalizeMacroValue(existingFood?.carbs) !== normalizeMacroValue(incomingFood?.carbs) ||
      normalizeMacroValue(existingFood?.fats) !== normalizeMacroValue(incomingFood?.fats) ||
      normalizeMacroValue(existingFood?.fiber) !== normalizeMacroValue(incomingFood?.fiber)
    );
  };

  useEffect(() => {
    loadGoals();
    loadFoods(currentDate);
    loadAllFoods();
  }, []);

  useEffect(() => {
    loadFoods(currentDate);
  }, [currentDate]);

  const loadGoals = async () => {
    try {
      const stored = await AsyncStorage.getItem(storageKey('goals'));
      console.log('Loaded goals:', stored);
      if (stored) {
        const parsedGoals = JSON.parse(stored);
        setGoals({
          calorieGoal: Number(parsedGoals?.calorieGoal || 2000),
          proteinGoal: Number(parsedGoals?.proteinGoal || 150),
          carbsGoal: Number(parsedGoals?.carbsGoal || 200),
          fatsGoal: Number(parsedGoals?.fatsGoal || 65),
          fiberGoal: Number(parsedGoals?.fiberGoal || 30),
        });
      }
    } catch (e) {
      console.error('Error loading goals:', e);
    }
  };

  const saveGoals = async (newGoals) => {
    setGoals(newGoals);
    try {
      await AsyncStorage.setItem(storageKey('goals'), JSON.stringify(newGoals));
      console.log('Saved goals:', newGoals);
    } catch (e) {
      console.error('Error saving goals:', e);
    }
  };

  const loadAllFoods = async () => {
    try {
      const [storedAllFoods, allKeys] = await Promise.all([
        AsyncStorage.getItem(storageKey('allFoods')),
        AsyncStorage.getAllKeys(),
      ]);

      const dataKeys = allKeys.filter((key) => key.startsWith(dataPrefix));
      const historicalEntries = dataKeys.length > 0 ? await AsyncStorage.multiGet(dataKeys) : [];

      const mergedFoodsByName = new Map();

      if (storedAllFoods) {
        const parsedAllFoods = JSON.parse(storedAllFoods);
        parsedAllFoods.forEach((food) => {
          if (food?.name) {
            mergedFoodsByName.set(normalizeFoodName(food.name), normalizeFoodForStorage(food));
          }
        });
      }

      historicalEntries.forEach(([, value]) => {
        if (!value) {
          return;
        }

        try {
          const parsed = JSON.parse(value);
          const dailyFoods = parsed?.foods || [];
          dailyFoods.forEach((food) => {
            if (food?.name) {
              // Keep the most recently seen values for each food name.
              mergedFoodsByName.set(normalizeFoodName(food.name), normalizeFoodForStorage(food));
            }
          });
        } catch (parseError) {
          console.error('Error parsing stored day foods:', parseError);
        }
      });

      const mergedFoods = Array.from(mergedFoodsByName.values());
      setAllFoods(mergedFoods);
      await saveAllFoods(mergedFoods);
    } catch (e) {
      console.error('Error loading foods:', e);
      setAllFoods([]);
    }
  };

  const saveAllFoods = async (foods) => {
    const normalizedFoods = foods.map(normalizeFoodForStorage);
    try {
      await AsyncStorage.setItem(storageKey('allFoods'), JSON.stringify(normalizedFoods));
    } catch (e) {
      console.error('Error saving foods:', e);
    }
  };

  const saveCaloriesBurned = async (burned) => {
    setCaloriesBurned(burned);
    // Also save to current date's data
    try {
      const stored = await AsyncStorage.getItem(storageKey(`data_${currentDate}`));
      const data = stored ? JSON.parse(stored) : { foods: [] };
      data.caloriesBurned = burned;
      await AsyncStorage.setItem(storageKey(`data_${currentDate}`), JSON.stringify(data));
    } catch (e) {
      console.error('Error saving calories burned:', e);
    }
  };

  const loadFoods = async (date) => {
    try {
      const stored = await AsyncStorage.getItem(storageKey(`data_${date}`));
      console.log('Loaded foods for', date, ':', stored);
      if (stored) {
        const data = JSON.parse(stored);
        setFoods(data.foods || []);
        setCaloriesBurned(data.caloriesBurned || 0);
        
        // Update allFoods with current foods
        if (data.foods) {
          const updatedFoods = [...allFoods];
          let didChange = false;

          data.foods.forEach((food) => {
            const normalizedFoodName = normalizeFoodName(food?.name);
            const existingFoodIndex = updatedFoods.findIndex(
              (f) => normalizeFoodName(f?.name) === normalizedFoodName
            );

            if (existingFoodIndex === -1) {
              updatedFoods.push(food);
              didChange = true;
              return;
            }

            if (hasMacroOrCalorieChanges(updatedFoods[existingFoodIndex], food)) {
              updatedFoods[existingFoodIndex] = food;
              didChange = true;
            }
          });

          if (didChange) {
            setAllFoods(updatedFoods);
            saveAllFoods(updatedFoods);
          }
        }
      } else {
        setFoods([]);
        setCaloriesBurned(0);
      }
    } catch (e) {
      console.error('Error loading foods:', e);
      setFoods([]);
    }
  };

  const saveFoods = async (date, newFoods) => {
    const normalizedFoods = newFoods.map(normalizeFoodForStorage);
    setFoods(normalizedFoods);
    try {
      await AsyncStorage.setItem(storageKey(`data_${date}`), JSON.stringify({
        foods: normalizedFoods,
        caloriesBurned: caloriesBurned
      }));
      console.log('Saved foods for', date, ':', normalizedFoods);
    } catch (e) {
      console.error('Error saving foods:', e);
    }
  };

  const addFood = (food) => {
    const normalizedFood = normalizeFoodForStorage(food);
    const newFoods = [...foods, normalizedFood];
    saveFoods(currentDate, newFoods);

    // Update allFoods with the new food
    const normalizedFoodName = normalizeFoodName(normalizedFood?.name);
    const existingFoodIndex = allFoods.findIndex(
      (f) => normalizeFoodName(f?.name) === normalizedFoodName
    );
    if (existingFoodIndex >= 0) {
      // Update existing food with new values (use most recent)
      const updatedAllFoods = [...allFoods];
      updatedAllFoods[existingFoodIndex] = normalizedFood;
      setAllFoods(updatedAllFoods);
      saveAllFoods(updatedAllFoods);
    } else {
      // Add new food
      const newAllFoods = [...allFoods, normalizedFood];
      setAllFoods(newAllFoods);
      saveAllFoods(newAllFoods);
    }
  };

  const removeFood = (index) => {
    const newFoods = foods.filter((_, i) => i !== index);
    saveFoods(currentDate, newFoods);
  };

  const replaceAllFoods = async (incomingFoods) => {
    const safeFoods = Array.isArray(incomingFoods) ? incomingFoods : [];
    const mergedFoodsByName = new Map();

    safeFoods.forEach((food) => {
      const normalizedName = normalizeFoodName(food?.name);
      if (!normalizedName) {
        return;
      }

      mergedFoodsByName.set(normalizedName, normalizeFoodForStorage(food));
    });

    const normalizedFoods = Array.from(mergedFoodsByName.values());
    await AsyncStorage.removeItem(storageKey('allFoods'));
    setAllFoods(normalizedFoods);
    await saveAllFoods(normalizedFoods);
  };

  const replaceMacroData = async (dailyRecords) => {
    const safeRecords = Array.isArray(dailyRecords) ? dailyRecords : [];
    const normalizedRecords = safeRecords
      .map((record) => {
        const date = String(record?.date || '').trim();
        if (!date) {
          return null;
        }

        const foods = Array.isArray(record?.foods)
          ? record.foods.map(normalizeFoodForStorage).filter((food) => normalizeFoodName(food?.name))
          : [];

        return {
          date,
          foods,
          caloriesBurned: Number(record?.caloriesBurned || 0),
        };
      })
      .filter(Boolean);

    const allKeys = await AsyncStorage.getAllKeys();
    const dataKeys = allKeys.filter((key) => key.startsWith(dataPrefix));
    if (dataKeys.length > 0) {
      await AsyncStorage.multiRemove(dataKeys);
    }

    const mergedFoodsByName = new Map();

    for (const record of normalizedRecords) {
      await AsyncStorage.setItem(
        storageKey(`data_${record.date}`),
        JSON.stringify({
          foods: record.foods,
          caloriesBurned: record.caloriesBurned,
        })
      );

      record.foods.forEach((food) => {
        const normalizedName = normalizeFoodName(food?.name);
        if (normalizedName) {
          mergedFoodsByName.set(normalizedName, food);
        }
      });
    }

    const mergedFoods = Array.from(mergedFoodsByName.values());
    setAllFoods(mergedFoods);
    await saveAllFoods(mergedFoods);

    const currentDateRecord = normalizedRecords.find((record) => record.date === currentDate);
    if (currentDateRecord) {
      setFoods(currentDateRecord.foods);
      setCaloriesBurned(currentDateRecord.caloriesBurned);
    } else {
      setFoods([]);
      setCaloriesBurned(0);
    }
  };

  const getStartOfWeek = (dateInput) => {
    const date = new Date(dateInput);
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - date.getDay());
    return date;
  };

  const getWeeklySummary = async (referenceDate = new Date()) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const startDate = getStartOfWeek(referenceDate);
    const currentWeekStart = getStartOfWeek(today);
    const fullWeekEnd = new Date(startDate);
    fullWeekEnd.setDate(startDate.getDate() + 6);

    const isCurrentWeek = startDate.getTime() === currentWeekStart.getTime();
    const endDate = isCurrentWeek ? today : fullWeekEnd;

    const toDateString = (date) => {
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    };

    const startKey = toDateString(startDate);
    const endKey = toDateString(endDate);
    const summary = {
      calories: 0,
      protein: 0,
      carbs: 0,
      fats: 0,
      fiber: 0,
      caloriesConsumed: 0,
      caloriesBurned: 0,
    };

    try {
      const allKeys = await AsyncStorage.getAllKeys();
      const dataKeys = allKeys.filter((key) => key.startsWith(dataPrefix));

      if (dataKeys.length === 0) {
        return summary;
      }

      const entries = await AsyncStorage.multiGet(dataKeys);

      entries.forEach(([key, value]) => {
        if (!value) {
          return;
        }

        const date = key.slice(dataPrefix.length);
        if (date < startKey || date > endKey) {
          return;
        }

        try {
          const parsed = JSON.parse(value);
          const dayFoods = Array.isArray(parsed?.foods) ? parsed.foods : [];

          dayFoods.forEach((food) => {
            const calories = Number(food?.calories || 0);
            const protein = Number(food?.protein || 0);
            const carbs = Number(food?.carbs || 0);
            const fats = Number(food?.fats || 0);
            const fiber = Number(food?.fiber || 0);

            summary.calories += calories;
            summary.protein += protein;
            summary.carbs += carbs;
            summary.fats += fats;
            summary.fiber += fiber;
          });

          summary.caloriesBurned += Number(parsed?.caloriesBurned || 0);
        } catch (parseError) {
          console.error('Error parsing weekly summary entry:', parseError);
        }
      });

      summary.caloriesConsumed = summary.calories;
      return summary;
    } catch (error) {
      console.error('Error building weekly summary:', error);
      return summary;
    }
  };

  const value = {
    goals,
    setGoals: saveGoals,
    currentDate,
    setCurrentDate,
    foods,
    addFood,
    removeFood,
    allFoods,
    replaceAllFoods,
    replaceMacroData,
    caloriesBurned,
    setCaloriesBurned: saveCaloriesBurned,
    getWeeklySummary,
  };

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
};