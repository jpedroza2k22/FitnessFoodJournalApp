import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Platform, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useData } from './DataContext';

const roundToOne = (value) => Math.round(Number(value || 0) * 10) / 10;

const getStartOfWeek = (dateInput) => {
  const date = new Date(dateInput);
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - date.getDay());
  return date;
};

const addDays = (dateInput, days) => {
  const date = new Date(dateInput);
  date.setDate(date.getDate() + days);
  return date;
};

const toDateKey = (dateInput) => {
  const date = new Date(dateInput);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const formatDisplayDate = (dateInput) => {
  return new Date(dateInput).toLocaleDateString('en-US', {
    month: 'short',
    day: '2-digit',
  });
};

const SummaryRow = ({ label, value, unit = '' }) => {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>
        {value}
        {unit}
      </Text>
    </View>
  );
};

const SummaryScreen = () => {
  const { getWeeklySummary, refreshJournal } = useData();
  const [weekStartDate, setWeekStartDate] = useState(() => getStartOfWeek(new Date()));
  const [showWeekPicker, setShowWeekPicker] = useState(false);
  const [pickerDate, setPickerDate] = useState(new Date());
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [summary, setSummary] = useState({
    calories: 0,
    protein: 0,
    carbs: 0,
    fats: 0,
    fiber: 0,
    caloriesConsumed: 0,
    caloriesBurned: 0,
  });

  const today = useMemo(() => {
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    return now;
  }, []);

  const currentWeekStart = useMemo(() => getStartOfWeek(today), [today]);
  const isCurrentWeek = toDateKey(weekStartDate) === toDateKey(currentWeekStart);
  const displayedWeekEndDate = isCurrentWeek ? today : addDays(weekStartDate, 6);
  const weekLabel = `${formatDisplayDate(weekStartDate)} - ${formatDisplayDate(displayedWeekEndDate)}`;

  const loadSummary = useCallback(async (showSpinner = false) => {
    if (showSpinner) {
      setIsLoading(true);
    }

    const weeklySummary = await getWeeklySummary(weekStartDate);
    setSummary(weeklySummary);

    if (showSpinner) {
      setIsLoading(false);
    }
  }, [getWeeklySummary, weekStartDate]);

  useEffect(() => {
    loadSummary(true);
  }, [loadSummary]);

  useFocusEffect(
    useCallback(() => {
      loadSummary(false);
    }, [loadSummary])
  );

  const onRefresh = useCallback(async () => {
    setIsRefreshing(true);
    if (await refreshJournal()) await loadSummary(false);
    setIsRefreshing(false);
  }, [loadSummary, refreshJournal]);

  const handlePreviousWeek = () => {
    setWeekStartDate((previousWeekStart) => addDays(previousWeekStart, -7));
  };

  const handleNextWeek = () => {
    if (isCurrentWeek) {
      return;
    }

    setWeekStartDate((previousWeekStart) => addDays(previousWeekStart, 7));
  };

  const openWeekPicker = () => {
    setPickerDate(new Date(weekStartDate));

    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: new Date(weekStartDate),
        mode: 'date',
        display: 'calendar',
        onChange: handlePickerChange,
        neutralButton: {
          label: 'Today',
        },
      });
      return;
    }

    setShowWeekPicker(true);
  };

  const handleApplyWeekPicker = () => {
    setWeekStartDate(getStartOfWeek(pickerDate));
    setShowWeekPicker(false);
  };

  const handleTodayPress = () => {
    setWeekStartDate(getStartOfWeek(new Date()));
    setShowWeekPicker(false);
  };

  const handlePickerChange = (event, selectedDate) => {
    if (event?.type === 'neutralButtonPressed') {
      setWeekStartDate(getStartOfWeek(new Date()));
      return;
    }

    if (event?.type === 'dismissed') {
      setShowWeekPicker(false);
      return;
    }

    if (selectedDate) {
      setPickerDate(selectedDate);

      if (Platform.OS === 'android') {
        setWeekStartDate(getStartOfWeek(selectedDate));
      }
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} />}
      >
        <Text style={styles.title}>Weekly Summary</Text>

        <View style={styles.weekNavContainer}>
          <TouchableOpacity style={styles.weekArrowButton} onPress={handlePreviousWeek}>
            <Ionicons name="chevron-back" size={20} color="#1b2a41" />
          </TouchableOpacity>
          <TouchableOpacity style={styles.weekRangeButton} onPress={openWeekPicker}>
            <Text style={styles.weekRangeText}>{weekLabel}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.weekArrowButton, isCurrentWeek && styles.weekArrowButtonDisabled]}
            onPress={handleNextWeek}
            disabled={isCurrentWeek}
          >
            <Ionicons name="chevron-forward" size={20} color={isCurrentWeek ? '#9aa6b8' : '#1b2a41'} />
          </TouchableOpacity>
        </View>

        <Text style={styles.subtitle}>Weekly totals for selected range</Text>

        {isLoading ? (
          <ActivityIndicator size="large" color="#0d6efd" style={styles.loader} />
        ) : (
          <>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Macros</Text>
              <SummaryRow label="Calories" value={Math.round(summary.calories)} unit=" cal" />
              <SummaryRow label="Protein" value={roundToOne(summary.protein)} unit=" g" />
              <SummaryRow label="Fats" value={roundToOne(summary.fats)} unit=" g" />
              <SummaryRow label="Carbohydrates" value={roundToOne(summary.carbs)} unit=" g" />
              <SummaryRow label="Fiber" value={roundToOne(summary.fiber)} unit=" g" />
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Calories</Text>
              <SummaryRow label="Total Consumed" value={Math.round(summary.caloriesConsumed)} unit=" kcal" />
              <SummaryRow label="Total Burned" value={Math.round(summary.caloriesBurned)} unit=" kcal" />
            </View>
            <View style={styles.card}>
              <Text style={styles.subtitle}>Calories burned information is based on data entered by the user, and are an approximate estimate. Fitness trackers are not always accurate.</Text>
            </View>
          </>
        )}
      </ScrollView>

      <Modal
        visible={showWeekPicker && Platform.OS !== 'android'}
        transparent
        animationType="fade"
        onRequestClose={() => setShowWeekPicker(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Pick Week</Text>

            <DateTimePicker
              mode="date"
              display="inline"
              value={pickerDate}
              onChange={handlePickerChange}
            />

            <View style={styles.modalButtonRow}>
              <TouchableOpacity style={styles.modalSecondaryButton} onPress={() => setShowWeekPicker(false)}>
                <Text style={styles.modalSecondaryButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalPrimaryButton} onPress={handleApplyWeekPicker}>
                <Text style={styles.modalPrimaryButtonText}>Apply</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity style={styles.todayButton} onPress={handleTodayPress}>
              <Text style={styles.todayButtonText}>Today</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f6f8fb',
  },
  content: {
    padding: 20,
    paddingBottom: 30,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: '#182230',
  },
  subtitle: {
    marginTop: 6,
    marginBottom: 10,
    fontSize: 14,
    color: '#526074',
    textAlign: 'center',
  },
  weekNavContainer: {
    marginTop: 12,
    marginBottom: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  weekArrowButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#e8eef8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekArrowButtonDisabled: {
    backgroundColor: '#f1f4fa',
  },
  weekRangeText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1b2a41',
  },
  weekRangeButton: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#eef3fb',
  },
  loader: {
    marginTop: 48,
  },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#dbe3ef',
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1b2a41',
    marginBottom: 12,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#eef2f8',
  },
  rowLabel: {
    flexShrink: 1,
    paddingRight: 4,
    fontSize: 15,
    color: '#3a4a61',
  },
  rowValue: {
    flexShrink: 0,
    fontSize: 15,
    fontWeight: '600',
    color: '#172338',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: '#ffffff',
    borderRadius: 14,
    padding: 16,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1b2a41',
    marginBottom: 8,
    textAlign: 'center',
  },
  modalButtonRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  modalSecondaryButton: {
    flex: 1,
    marginRight: 6,
    borderWidth: 1,
    borderColor: '#c5d0e2',
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  modalSecondaryButtonText: {
    color: '#364860',
    fontWeight: '600',
  },
  modalPrimaryButton: {
    flex: 1,
    marginLeft: 6,
    backgroundColor: '#0d6efd',
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  modalPrimaryButtonText: {
    color: '#ffffff',
    fontWeight: '700',
  },
  todayButton: {
    marginTop: 10,
    backgroundColor: '#1b8f3f',
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
  },
  todayButtonText: {
    color: '#ffffff',
    fontWeight: '700',
  },
});

export default SummaryScreen;
