import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, StyleSheet, Alert, Linking, TouchableOpacity, Image, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useData } from './DataContext';
import Constants from 'expo-constants';

const sanitizeMacroInput = (text) => {
  const normalized = text.replace(/[^0-9.]/g, '');

  if (!normalized) {
    return '';
  }

  const [wholePartRaw, ...decimalParts] = normalized.split('.');
  const wholePart = wholePartRaw.slice(0, 3);
  const decimalPart = decimalParts.join('').slice(0, 2);

  if (normalized.startsWith('.')) {
    return decimalPart ? `0.${decimalPart}` : '0.';
  }

  if (normalized.includes('.')) {
    return decimalPart ? `${wholePart}.${decimalPart}` : `${wholePart}.`;
  }

  return wholePart;
};

const PreferencesScreen = ({ navigation, onSignOut }) => {
  const { goals, setGoals } = useData();
  const [calorieGoal, setCalorieGoal] = useState(goals.calorieGoal.toString());
  const [proteinGoal, setProteinGoal] = useState(goals.proteinGoal.toString());
  const [carbsGoal, setCarbsGoal] = useState(goals.carbsGoal?.toString() || '200');
  const [fatsGoal, setFatsGoal] = useState(goals.fatsGoal?.toString() || '65');
  const [fiberGoal, setFiberGoal] = useState(goals.fiberGoal?.toString() || '30');

  useEffect(() => {
    setCalorieGoal(goals.calorieGoal.toString());
    setProteinGoal(goals.proteinGoal.toString());
    setCarbsGoal(goals.carbsGoal?.toString() || '200');
    setFatsGoal(goals.fatsGoal?.toString() || '65');
    setFiberGoal(goals.fiberGoal?.toString() || '30');
  }, [goals]);

  const handleSave = async () => {
    const saved = await setGoals({
      carbsGoal: parseFloat(carbsGoal),
      fatsGoal: parseFloat(fatsGoal),
      fiberGoal: parseFloat(fiberGoal),
      calorieGoal: parseFloat(calorieGoal),
      proteinGoal: parseFloat(proteinGoal),
    });
    if (saved) navigation.goBack();
  };

  const handleManageData = async () => {
    try {
      await Linking.openURL('https://www.fitnessforthekingdom.com/client/');
    } catch (error) {
      console.error('Error opening Manage Data:', error);
      Alert.alert('Unable to Open', 'Could not open the Manage Data website.');
    }
  };

  const handleDeleteData = async () => {
    try {
      await Linking.openURL('https://www.fitnessforthekingdom.com/data-management/');
    } catch (error) {
      console.error('Error opening data deletion request:', error);
      Alert.alert('Unable to Open', 'Could not open the data deletion request website.');
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>Set Goals</Text>
        <Text style={styles.inputLabel}>Calorie Goal</Text>
        <TextInput
          placeholder="Calorie Goal"
          value={calorieGoal}
          onChangeText={setCalorieGoal}
          keyboardType="numeric"
          style={styles.input}
        />
        <Text style={styles.inputLabel}>Protein Goal (g)</Text>
        <TextInput
          placeholder="Protein Goal (g)"
          value={proteinGoal}
          onChangeText={(text) => setProteinGoal(sanitizeMacroInput(text))}
          keyboardType="numeric"
          style={styles.input}
          maxLength={6}
        />
        <Text style={styles.inputLabel}>Carbs Goal (g)</Text>
        <TextInput
          placeholder="Carbs Goal (g)"
          value={carbsGoal}
          onChangeText={(text) => setCarbsGoal(sanitizeMacroInput(text))}
          keyboardType="numeric"
          style={styles.input}
          maxLength={6}
        />
        <Text style={styles.inputLabel}>Fats Goal (g)</Text>
        <TextInput
          placeholder="Fats Goal (g)"
          value={fatsGoal}
          onChangeText={(text) => setFatsGoal(sanitizeMacroInput(text))}
          keyboardType="numeric"
          style={styles.input}
          maxLength={6}
        />
        <Text style={styles.inputLabel}>Fiber Goal (g)</Text>
        <TextInput
          placeholder="Fiber Goal (g)"
          value={fiberGoal}
          onChangeText={(text) => setFiberGoal(sanitizeMacroInput(text))}
          keyboardType="numeric"
          style={styles.input}
          maxLength={6}
        />
        <TouchableOpacity style={styles.saveButton} onPress={handleSave}>
          <Text style={styles.saveButtonText}>Save Goals</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.manageDataButton} onPress={handleManageData}>
          <Text style={styles.manageDataButtonText}>Manage Data</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.deleteDataButton} onPress={handleDeleteData} accessibilityRole="button">
          <Text style={styles.manageDataButtonText}>Request Data Deletion</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.signOutButton} onPress={onSignOut}>
          <Text style={styles.manageDataButtonText}>Sign Out</Text>
        </TouchableOpacity>
        <Text style={styles.build_text}>A Techmageddon Product</Text>
        <Image source={require('./assets/techmageddon_logo-black.png')} style={styles.logo} />
        <Text style={styles.versionText}>Version {Constants.expoConfig?.version ?? '—'} ({Constants.expoConfig?.android?.versionCode ?? Constants.expoConfig?.ios?.buildNumber ?? '—'})</Text>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, backgroundColor: '#fff' },
  scrollContent: { paddingBottom: 24 },
  title: { fontSize: 18, fontWeight: 'bold', marginBottom: 20 },
  inputLabel: { fontSize: 14, fontWeight: '600', color: '#333', marginBottom: 6 },
  build_text: { textAlign: 'center', color: '#aaa', fontSize: 14, marginTop: 10,marginBottom: 0 },
  logo: { height: 50,resizeMode: 'contain', alignSelf: 'center', marginTop: 0, marginBottom:0 },
  input: { borderWidth: 1, borderColor: '#ccc', padding: 10, marginBottom: 10 },
  saveButton: {
    backgroundColor: '#2196F3',
    padding: 14,
    borderRadius: 8,
    alignItems: 'center',
    marginBottom: 10,
  },
  saveButtonText: { color: '#fff', fontWeight: 'bold', fontSize: 15 },
  manageDataButton: {
    marginTop: 50,
    backgroundColor: '#19910e',
    padding: 14,
    borderRadius: 8,
    alignItems: 'center',
  },
  manageDataButtonText: { color: '#fff', fontWeight: 'bold', fontSize: 15 },
  deleteDataButton: {
    marginTop: 10,
    backgroundColor: '#b42318',
    padding: 14,
    borderRadius: 8,
    alignItems: 'center',
  },
  signOutButton: {
    marginTop: 10,
    backgroundColor: '#555',
    padding: 14,
    borderRadius: 8,
    alignItems: 'center',
  },
  versionText: { marginTop: 24, textAlign: 'center', color: '#aaa', fontSize: 12, marginTop: 0 },
});

export default PreferencesScreen;