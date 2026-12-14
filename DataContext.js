import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { emptyJournal, migrateLocalJournal } from './journalMigration';

const DataContext = createContext();
export const useData = () => useContext(DataContext);

const dateKey = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const nameKey = (name) => name.trim().toLowerCase();

export const DataProvider = ({ children, userId, session, onSignOut }) => {
  const [journal, setJournal] = useState(null);
  const [currentDate, setCurrentDate] = useState(() => dateKey(new Date()));
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const current = useRef(null);
  const inFlight = useRef(false);
  const mounted = useRef(true);

  const load = useCallback(async () => {
    setLoadError('');
    setJournal(null);
    try {
      const remote = await session.load();
      const migrated = await migrateLocalJournal(userId, session, remote);
      if (!mounted.current) return;
      current.current = { version: migrated.version, journal: migrated.journal || emptyJournal() };
      setJournal(current.current.journal);
    } catch (error) {
      if (mounted.current) setLoadError(error.message);
    }
  }, [session, userId]);

  useEffect(() => {
    mounted.current = true;
    load();
    return () => { mounted.current = false; };
  }, [load]);

  const update = async (change) => {
    if (inFlight.current) return false;
    inFlight.current = true;
    setSaving(true);
    try {
      const next = change(current.current.journal);
      const saved = await session.save(current.current.version, next);
      if (!saved.journal) throw new Error('The journal service returned an invalid response.');
      current.current = saved;
      if (mounted.current) setJournal(saved.journal);
      return true;
    } catch (error) {
      if (mounted.current) {
        if (error.code === 'CONFLICT') {
          setLoadError('Your journal changed on another device. Reload it to see the latest data. Your change was not saved.');
          setJournal(null);
        } else {
          Alert.alert('Journal Not Saved', `${error.message}\n\nThe save could not be confirmed. Retry or reload before making further changes.`);
        }
      }
      return false;
    } finally {
      inFlight.current = false;
      if (mounted.current) setSaving(false);
    }
  };

  if (!journal) {
    return (
      <View style={styles.center}>
        {loadError ? (
          <>
            <Text style={styles.error}>{loadError}</Text>
            <TouchableOpacity onPress={load} style={styles.button}><Text style={styles.buttonText}>Retry</Text></TouchableOpacity>
            <TouchableOpacity onPress={onSignOut} style={styles.button}><Text style={styles.buttonText}>Sign Out</Text></TouchableOpacity>
          </>
        ) : <ActivityIndicator size="large" />}
      </View>
    );
  }

  const currentDay = journal.days.find((day) => day.date === currentDate);
  const foods = currentDay?.foods || [];
  const caloriesBurned = currentDay?.caloriesBurned || 0;
  const updateDay = (previous, date, transform) => {
    const index = previous.days.findIndex((day) => day.date === date);
    const days = [...previous.days];
    const day = index < 0 ? { date, foods: [], caloriesBurned: 0 } : days[index];
    const updated = transform(day);
    if (index < 0) days.push(updated);
    else days[index] = updated;
    return days;
  };

  const addFood = (food) => update((previous) => {
    const normalized = { ...food, name: food.name.trimEnd() };
    const savedFoods = [...previous.savedFoods];
    const index = savedFoods.findIndex((item) => nameKey(item.name) === nameKey(normalized.name));
    if (index < 0) savedFoods.push(normalized);
    else savedFoods[index] = normalized;
    return {
      ...previous,
      savedFoods,
      days: updateDay(previous, currentDate, (day) => ({ ...day, foods: [...day.foods, normalized] })),
    };
  });

  const removeFood = (index) => update((previous) => ({
    ...previous,
    days: updateDay(previous, currentDate, (day) => ({ ...day, foods: day.foods.filter((_, i) => i !== index) })),
  }));

  const setCaloriesBurned = (amount) => update((previous) => ({
    ...previous,
    days: updateDay(previous, currentDate, (day) => ({ ...day, caloriesBurned: amount })),
  }));

  const refreshJournal = async () => {
    if (inFlight.current) return false;
    inFlight.current = true;
    setSaving(true);
    try {
      const remote = await session.load();
      current.current = { version: remote.version, journal: remote.journal || emptyJournal() };
      if (mounted.current) setJournal(current.current.journal);
      return true;
    } catch (error) {
      if (mounted.current) Alert.alert('Journal Not Refreshed', error.message);
      return false;
    } finally {
      inFlight.current = false;
      if (mounted.current) setSaving(false);
    }
  };

  const getWeeklySummary = async (referenceDate = new Date()) => {
    const start = new Date(referenceDate);
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - start.getDay());
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const currentWeek = new Date(today);
    currentWeek.setDate(currentWeek.getDate() - currentWeek.getDay());
    if (start.getTime() === currentWeek.getTime()) end.setTime(today.getTime());
    const summary = { calories: 0, protein: 0, carbs: 0, fats: 0, fiber: 0, caloriesConsumed: 0, caloriesBurned: 0 };
    current.current.journal.days.forEach((day) => {
      if (day.date < dateKey(start) || day.date > dateKey(end)) return;
      day.foods.forEach((food) => {
        ['calories', 'protein', 'carbs', 'fats', 'fiber'].forEach((key) => { summary[key] += food[key]; });
      });
      summary.caloriesBurned += day.caloriesBurned;
    });
    summary.caloriesConsumed = summary.calories;
    return summary;
  };

  const value = {
    goals: journal.goals,
    setGoals: (goals) => update((previous) => ({ ...previous, goals })),
    currentDate,
    setCurrentDate,
    foods,
    addFood,
    removeFood,
    allFoods: journal.savedFoods,
    caloriesBurned,
    setCaloriesBurned,
    getWeeklySummary,
    refreshJournal,
  };

  return (
    <DataContext.Provider value={value}>
      <View style={styles.container}>
        {children}
        {saving && <View style={styles.overlay}><ActivityIndicator size="large" /></View>}
      </View>
    </DataContext.Provider>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: '#fff' },
  error: { textAlign: 'center', marginBottom: 16 },
  button: { backgroundColor: '#2196F3', padding: 12, borderRadius: 8, marginTop: 10 },
  buttonText: { color: '#fff', fontWeight: 'bold' },
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(255,255,255,0.6)', alignItems: 'center', justifyContent: 'center' },
});
