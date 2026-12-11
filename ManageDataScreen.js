import React from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useData } from './DataContext';

const ManageDataScreen = () => {
  const { replaceAllFoods, replaceMacroData } = useData();

  const parseCsvLine = (line) => {
    const fields = [];
    let currentField = '';
    let insideQuotes = false;

    for (let index = 0; index < line.length; index += 1) {
      const character = line[index];

      if (character === '"') {
        if (insideQuotes && line[index + 1] === '"') {
          currentField += '"';
          index += 1;
        } else {
          insideQuotes = !insideQuotes;
        }
        continue;
      }

      if (character === ',' && !insideQuotes) {
        fields.push(currentField);
        currentField = '';
        continue;
      }

      currentField += character;
    }

    fields.push(currentField);
    return fields;
  };

  const parseDailyMacroCsv = (fileContents) => {
    const lines = String(fileContents || '')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      return [];
    }

    const firstRow = parseCsvLine(lines[0]).map((value) => value.trim().toLowerCase());
    const dataLines = firstRow[0] === 'date' ? lines.slice(1) : lines;
    const recordsByDate = new Map();

    dataLines.forEach((line) => {
      const [dateRaw, nameRaw, caloriesRaw, proteinRaw, carbsRaw, fatsRaw, fiberRaw, burnedRaw] = parseCsvLine(line);
      const date = String(dateRaw || '').trim();

      if (!date) {
        return;
      }

      const existingRecord = recordsByDate.get(date) || { date, foods: [], caloriesBurned: 0 };
      const burnedValue = String(burnedRaw || '').trim();

      if (burnedValue !== '') {
        const parsedBurned = Number(burnedValue);
        if (!Number.isNaN(parsedBurned)) {
          existingRecord.caloriesBurned = parsedBurned;
        }
      }

      const name = String(nameRaw || '').trim();
      if (name) {
        existingRecord.foods.push({
          name,
          calories: Number(caloriesRaw || 0),
          protein: Number(proteinRaw || 0),
          carbs: Number(carbsRaw || 0),
          fats: Number(fatsRaw || 0),
          fiber: Number(fiberRaw || 0),
        });
      }

      recordsByDate.set(date, existingRecord);
    });

    return Array.from(recordsByDate.values());
  };

  const handleDownloadDailyMacroCSV = async () => {
    try {
      const allKeys = await AsyncStorage.getAllKeys();
      const dataKeys = allKeys.filter((k) => k.startsWith('data_')).sort();

      if (dataKeys.length === 0) {
        Alert.alert('No Data', 'There is no food data to export.');
        return;
      }

      const rows = ['Date,Food Name,Calories,Protein (g),Carbs (g),Fats (g),Fiber (g),Calories Burned'];

      for (const key of dataKeys) {
        const date = key.replace('data_', '');
        const stored = await AsyncStorage.getItem(key);
        if (!stored) continue;

        const { foods: dayFoods = [], caloriesBurned: burned = 0 } = JSON.parse(stored);

        if (dayFoods.length === 0) {
          rows.push(`${date},,,,,,,${burned}`);
        } else {
          dayFoods.forEach((food, index) => {
            const name = `"${String(food.name ?? '').replace(/"/g, '""')}"`;
            rows.push(
              `${date},${name},${food.calories ?? ''},${food.protein ?? ''},${food.carbs ?? ''},${food.fats ?? ''},${food.fiber ?? ''},${index === 0 ? burned : ''}`
            );
          });
        }
      }

      const csv = rows.join('\n');
      const now = new Date();
      const year = now.getFullYear();
      const month = String(now.getMonth() + 1).padStart(2, '0');
      const day = String(now.getDate()).padStart(2, '0');
      const fileName = `macro_tracker_export-${year}-${month}-${day}.csv`;
      const fileUri = FileSystem.cacheDirectory + fileName;
      await FileSystem.writeAsStringAsync(fileUri, csv, { encoding: 'utf8' });

      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(fileUri, { mimeType: 'text/csv', dialogTitle: 'Save Daily Macro CSV' });
      } else {
        Alert.alert('Sharing not available', `File saved to: ${fileUri}`);
      }
    } catch (e) {
      console.error('Error exporting CSV:', e);
      Alert.alert('Export Failed', 'An error occurred while exporting data.');
    }
  };

  const handleDownloadSavedFoodsJSON = async () => {
    try {
      const storedAllFoods = await AsyncStorage.getItem('allFoods');
      const allFoods = storedAllFoods ? JSON.parse(storedAllFoods) : [];

      if (!allFoods.length) {
        Alert.alert('No Data', 'There are no saved foods to export.');
        return;
      }

      const json = JSON.stringify(allFoods, null, 2);
      const now = new Date();
      const year = now.getFullYear();
      const month = String(now.getMonth() + 1).padStart(2, '0');
      const day = String(now.getDate()).padStart(2, '0');
      const fileName = `macro_tracker_saved_foods-${year}-${month}-${day}.json`;
      const fileUri = FileSystem.cacheDirectory + fileName;
      await FileSystem.writeAsStringAsync(fileUri, json, { encoding: 'utf8' });

      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(fileUri, { mimeType: 'application/json', dialogTitle: 'Save Saved Foods JSON' });
      } else {
        Alert.alert('Sharing not available', `File saved to: ${fileUri}`);
      }
    } catch (e) {
      console.error('Error exporting saved foods JSON:', e);
      Alert.alert('Export Failed', 'An error occurred while exporting saved foods data.');
    }
  };

  const handleImportSavedFoodsJSON = async () => {
    try {
      const picked = await File.pickFileAsync(undefined, 'application/json');
      const pickedFile = Array.isArray(picked) ? picked[0] : picked;

      if (!pickedFile) {
        return;
      }

      const fileContents = await pickedFile.text();

      const parsedFoods = JSON.parse(fileContents);

      if (!Array.isArray(parsedFoods)) {
        Alert.alert('Invalid File', 'Expected a JSON array of saved foods.');
        return;
      }

      const validFoods = parsedFoods.filter((food) => typeof food === 'object' && food !== null);

      if (!validFoods.length) {
        Alert.alert('Invalid File', 'No valid foods were found in this file.');
        return;
      }

      const shouldOverwrite = await new Promise((resolve) => {
        Alert.alert(
          'Overwrite Saved Foods?',
          'Importing will overwrite all saved items in your current foods database. Continue?',
          [
            { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
            { text: 'Overwrite', style: 'destructive', onPress: () => resolve(true) },
          ]
        );
      });

      if (!shouldOverwrite) {
        return;
      }

      await replaceAllFoods(validFoods);
      Alert.alert('Import Complete', `Imported ${validFoods.length} saved foods.`);
    } catch (e) {
      const errorMessage = String(e?.message || '').toLowerCase();
      if (errorMessage.includes('cancel')) {
        return;
      }

      console.error('Error importing saved foods JSON:', e);
      Alert.alert('Import Failed', 'An error occurred while importing saved foods data.');
    }
  };

  const handleImportDailyMacroCSV = async () => {
    try {
      const shouldOpenPicker = await new Promise((resolve) => {
        Alert.alert(
          'Import Daily Macro DB?',
          'This will overwrite your current daily macro database and replace it with the imported file. Continue?',
          [
            { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
            { text: 'Continue', onPress: () => resolve(true) },
          ]
        );
      });

      if (!shouldOpenPicker) {
        return;
      }

      const picked = await File.pickFileAsync(undefined, 'text/csv');
      const pickedFile = Array.isArray(picked) ? picked[0] : picked;

      if (!pickedFile) {
        return;
      }

      const fileContents = await pickedFile.text();
      const parsedRecords = parseDailyMacroCsv(fileContents);

      if (!parsedRecords.length) {
        Alert.alert('Invalid File', 'No daily macro records were found in this file.');
        return;
      }

      await replaceMacroData(parsedRecords);
      Alert.alert('Import Complete', `Imported ${parsedRecords.length} daily records.`);
    } catch (e) {
      const errorMessage = String(e?.message || '').toLowerCase();
      if (errorMessage.includes('cancel')) {
        return;
      }

      console.error('Error importing daily macro CSV:', e);
      Alert.alert('Import Failed', 'An error occurred while importing daily macro data.');
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Text style={styles.title}>Manage Data</Text>
        <TouchableOpacity style={styles.button} onPress={handleDownloadDailyMacroCSV}>
          <Text style={styles.buttonText}>Download Daily Macro DB</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.button} onPress={handleDownloadSavedFoodsJSON}>
          <Text style={styles.buttonText}>Download Saved Foods DB</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.importButton} onPress={handleImportDailyMacroCSV}>
          <Text style={styles.buttonText}>Import Daily Macro DB</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.importButton} onPress={handleImportSavedFoodsJSON}>
          <Text style={styles.buttonText}>Import Saved Foods DB</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff', padding: 20 },
  scrollContent: { paddingBottom: 24 },
  title: { fontSize: 20, fontWeight: 'bold', marginBottom: 20 },
  button: {
    backgroundColor: '#19910e',
    padding: 14,
    borderRadius: 8,
    alignItems: 'center',
    marginBottom: 12,
  },
  importButton: {
    backgroundColor: '#1b6ac9',
    padding: 14,
    borderRadius: 8,
    alignItems: 'center',
    marginBottom: 12,
  },
  buttonText: { color: '#fff', fontWeight: 'bold', fontSize: 15 },
});

export default ManageDataScreen;
