import React, { useState, useRef } from 'react';
import { View, Text, TextInput, ScrollView, StyleSheet, TouchableOpacity, KeyboardAvoidingView, Platform, Modal, Keyboard, Alert, ActivityIndicator } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { BannerAd, BannerAdSize, TestIds } from 'react-native-google-mobile-ads';
import { useData } from './DataContext';

const USDA_API_KEY = process.env.EXPO_PUBLIC_USDA_API_KEY;
const USDA_SEARCH_ENDPOINT = 'https://api.nal.usda.gov/fdc/v1/foods/search';
const AD_BANNER_HEIGHT = 70;
const isValidUsdaKey = (value) => {
const normalized = String(value || '').trim();

  if (!normalized) {
    return false;
  }

  // Prevent placeholder/example keys from being treated as valid in release builds.
  if (normalized.toLowerCase() === 'your_usda_api_key') {
    return false;
  }

  return true;
};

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

const roundToOneDecimal = (value) => {
  return Math.round(value * 10) / 10;
};

const getNutrientValueFromFood = (food, nutrientNames, nutrientNumbers = []) => {
  const nutrients = Array.isArray(food?.foodNutrients) ? food.foodNutrients : [];

  for (const nutrient of nutrients) {
    const nutrientName = String(nutrient?.nutrientName || nutrient?.name || '').toLowerCase();
    const nutrientNumber = String(nutrient?.nutrientNumber || '');
    const nutrientValue = Number(nutrient?.value ?? nutrient?.amount);

    if (!Number.isFinite(nutrientValue)) {
      continue;
    }

    const isNameMatch = nutrientNames.some((name) => nutrientName.includes(name.toLowerCase()));
    const isNumberMatch = nutrientNumbers.includes(nutrientNumber);

    if (isNameMatch || isNumberMatch) {
      return nutrientValue;
    }
  }

  return null;
};

const getServingScaleFactor = (food) => {
  const servingSize = Number(food?.servingSize);
  const servingSizeUnit = String(food?.servingSizeUnit || '').toLowerCase();
  const isGramUnit = ['g', 'grm', 'gm', 'gram', 'grams'].includes(servingSizeUnit);

  if (!Number.isFinite(servingSize) || servingSize <= 0 || !isGramUnit) {
    return null;
  }

  return servingSize / 100;
};

const getPerServingMacroValue = (food, labelValue, nutrientValue) => {
  if (Number.isFinite(labelValue)) {
    return labelValue;
  }

  if (!Number.isFinite(nutrientValue)) {
    return null;
  }

  const dataType = String(food?.dataType || '').toLowerCase();
  const servingScaleFactor = getServingScaleFactor(food);

  if (dataType === 'branded' && servingScaleFactor) {
    return nutrientValue * servingScaleFactor;
  }

  return nutrientValue;
};

const toMacroFieldString = (value) => (Number.isFinite(value) ? sanitizeMacroInput(String(value)) : '');

const HomeScreen = ({ navigation }) => {
  const { goals, currentDate, setCurrentDate, foods, addFood, removeFood, allFoods, caloriesBurned, setCaloriesBurned } = useData();
  const tabBarHeight = useBottomTabBarHeight();
  const insets = useSafeAreaInsets();
  const adBottomOffset = Math.max(0, tabBarHeight - insets.bottom - 12);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [showPicker, setShowPicker] = useState(false);
  const [showCameraModal, setShowCameraModal] = useState(false);
  const [hasScannedUpc, setHasScannedUpc] = useState(false);
  const hasScannedUpcRef = useRef(false);
  const [isFetchingUpcData, setIsFetchingUpcData] = useState(false);
  const [name, setName] = useState('');
  const [calories, setCalories] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fats, setFats] = useState('');
  const [fiber, setFiber] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [filteredSuggestions, setFilteredSuggestions] = useState([]);

  const [tempDate, setTempDate] = useState(null);

  const onDateChange = (event, selectedDate) => {
    if (Platform.OS === 'android') {
      setShowPicker(false);
      if (selectedDate) {
        const year = selectedDate.getFullYear();
        const month = String(selectedDate.getMonth() + 1).padStart(2, '0');
        const day = String(selectedDate.getDate()).padStart(2, '0');
        setCurrentDate(`${year}-${month}-${day}`);
      }
    } else {
      if (selectedDate) {
        setTempDate(selectedDate);
      }
    }
  };

  const confirmIOSDate = () => {
    if (tempDate) {
      const year = tempDate.getFullYear();
      const month = String(tempDate.getMonth() + 1).padStart(2, '0');
      const day = String(tempDate.getDate()).padStart(2, '0');
      setCurrentDate(`${year}-${month}-${day}`);
    }
    setTempDate(null);
    setShowPicker(false);
  };

  const fetchAndPopulateByUpc = async (upcCode) => {
    console.log('[USDA] key present:', isValidUsdaKey(USDA_API_KEY), '| raw length:', String(USDA_API_KEY || '').length);
    if (!isValidUsdaKey(USDA_API_KEY)) {
      const handled = new Error('Missing EXPO_PUBLIC_USDA_API_KEY');
      handled.alreadyHandled = true;
      Alert.alert(
        'USDA API Key Missing',
        'Set EXPO_PUBLIC_USDA_API_KEY in .env.local for local runs and in EAS production environment variables for release builds.'
      );
      throw handled;
    }

    const endpoint = `${USDA_SEARCH_ENDPOINT}?api_key=${encodeURIComponent(USDA_API_KEY)}&query=${encodeURIComponent(upcCode)}`;
    console.log('[USDA] fetching endpoint (key redacted):', `${USDA_SEARCH_ENDPOINT}?api_key=REDACTED&query=${encodeURIComponent(upcCode)}`);
    const response = await fetch(endpoint);
    console.log('[USDA] response status:', response.status);

    if (!response.ok) {
      throw new Error(`USDA lookup failed (${response.status})`);
    }

    const payload = await response.json();
    console.log('USDA UPC search response:', payload);
    const foodsFromSearch = Array.isArray(payload?.foods) ? payload.foods : [];

    if (!foodsFromSearch.length) {
      // Close the camera modal and reset scan state before showing alert
      setShowCameraModal(false);
      setTimeout(() => {
        Alert.alert('No Match Found', `No food record was found for UPC ${upcCode}.`);
      }, 300);
      return;
    }

    const matchedFood =
      foodsFromSearch.find((food) => String(food?.gtinUpc || '').trim() === upcCode) || foodsFromSearch[0];
    console.log('USDA matched food for UPC', upcCode, ':', matchedFood);

    const labelNutrients = matchedFood?.labelNutrients || {};
    const caloriesValue = getPerServingMacroValue(
      matchedFood,
      Number(labelNutrients?.calories?.value),
      getNutrientValueFromFood(matchedFood, ['energy'], ['1008', '208'])
    );
    const proteinValue = roundToOneDecimal(getPerServingMacroValue(
      matchedFood,
      Number(labelNutrients?.protein?.value),
      getNutrientValueFromFood(matchedFood, ['protein'], ['1003', '203'])
    ));
    const carbsValue = roundToOneDecimal(getPerServingMacroValue(
      matchedFood,
      Number(labelNutrients?.carbohydrate?.value),
      getNutrientValueFromFood(matchedFood, ['carbohydrate'], ['1005', '205'])
    ));
    const fatsValue = roundToOneDecimal(getPerServingMacroValue(
      matchedFood,
      Number(labelNutrients?.fat?.value),
      getNutrientValueFromFood(matchedFood, ['total lipid', 'fat'], ['1004', '204'])
    ));
    const fiberValue = roundToOneDecimal(getPerServingMacroValue(
      matchedFood,
      Number(labelNutrients?.fiber?.value ?? labelNutrients?.dietaryFiber?.value),
      getNutrientValueFromFood(matchedFood, ['fiber', 'dietary fiber'], ['1079', '291'])
    ));

    console.log('USDA per-serving macros:', {
      upcCode,
      servingSize: matchedFood?.servingSize,
      servingSizeUnit: matchedFood?.servingSizeUnit,
      caloriesValue,
      proteinValue,
      carbsValue,
      fatsValue,
      fiberValue,
    });

    setName(String(matchedFood?.description || '').trim());
    setCalories(Number.isFinite(caloriesValue) ? String(Math.round(caloriesValue)) : '');
    setProtein(toMacroFieldString(proteinValue));
    setCarbs(toMacroFieldString(carbsValue));
    setFats(toMacroFieldString(fatsValue));
    setFiber(toMacroFieldString(fiberValue));
  };

  const openUpcCamera = async () => {
    if (!cameraPermission?.granted) {
      const permissionResult = await requestCameraPermission();
      if (!permissionResult?.granted) {
        Alert.alert('Camera Permission Needed', 'Please allow camera access to scan UPC barcodes.');
        return;
      }
    }

    setHasScannedUpc(false);
    hasScannedUpcRef.current = false;
    setShowCameraModal(true);
  };

  const closeUpcCamera = () => {
    setShowCameraModal(false);
    setHasScannedUpc(false);
    hasScannedUpcRef.current = false;
  };

  const handleUpcScanned = async ({ data }) => {
    if (hasScannedUpcRef.current || hasScannedUpc || isFetchingUpcData) {
      return;
    }

    // Disable scanner immediately (sync and async)
    hasScannedUpcRef.current = true;
    setHasScannedUpc(true);
    setIsFetchingUpcData(true);

    const upcDigits = String(data || '').replace(/\D/g, '');
    if (upcDigits.length < 8) {
      setIsFetchingUpcData(false);
      setHasScannedUpc(false);
      hasScannedUpcRef.current = false;
      return;
    }

    try {
      await fetchAndPopulateByUpc(upcDigits);
      closeUpcCamera();
    } catch (error) {
      console.error('Error looking up USDA food by UPC:', error?.message, error);
      if (!error?.alreadyHandled) {
        closeUpcCamera();
        setTimeout(() => {
          Alert.alert('Lookup Failed', `Unable to fetch food details from USDA right now.\n\n${error?.message || 'Unknown error'}`);
        }, 300);
      }
    } finally {
      setIsFetchingUpcData(false);
      // Do not reset hasScannedUpcRef here; only reset when user closes modal or explicitly wants to scan again
    }
  };

  const handleAddFood = () => {
    if (name && calories) {
      addFood({
        name,
        calories: parseFloat(calories),
        protein: parseFloat(protein) || 0,
        carbs: parseFloat(carbs) || 0,
        fats: parseFloat(fats) || 0,
        fiber: parseFloat(fiber) || 0,
      });
      setName('');
      setCalories('');
      setProtein('');
      setCarbs('');
      setFats('');
      setFiber('');
      setShowSuggestions(false);
    }
  };

  const handleNameChange = (text) => {
    setName(text);
    if (text.length > 0) {
      const filtered = allFoods
        .filter(food => food.name.toLowerCase().includes(text.toLowerCase()))
        .map(food => food.name);
      setFilteredSuggestions(filtered);
      setShowSuggestions(filtered.length > 0);
    } else {
      setShowSuggestions(false);
    }
  };

  const selectSuggestion = (suggestion) => {
    setName(suggestion);
    setShowSuggestions(false);
    
    // Find the food data and populate calories and macros.
    const foodData = allFoods.find(food => food.name === suggestion);
    if (foodData) {
      setCalories(foodData.calories.toString());
      setProtein(sanitizeMacroInput(foodData.protein?.toString() || ''));
      setCarbs(sanitizeMacroInput(foodData.carbs?.toString() || ''));
      setFats(sanitizeMacroInput(foodData.fats?.toString() || ''));
      setFiber(sanitizeMacroInput(foodData.fiber?.toString() || ''));
    }
  };

  const totalCalories = foods.reduce((sum, food) => sum + food.calories, 0);
  const totalProtein = foods.reduce((sum, food) => sum + food.protein, 0);
  const totalCarbs = foods.reduce((sum, food) => sum + (food.carbs || 0), 0);
  const totalFats = foods.reduce((sum, food) => sum + (food.fats || 0), 0);
  const totalFiber = foods.reduce((sum, food) => sum + (food.fiber || 0), 0);
  const proteinCaloriePercentage = totalCalories > 0 ? ((totalProtein * 4 / totalCalories) * 100).toFixed(2) : '0.00';
  const burnedCalories = caloriesBurned || 0;
  const remainingCalories = Math.max(0, goals.calorieGoal - totalCalories);
  const bannerUnitId =
    Platform.OS === 'ios'
      ? 'ca-app-pub-8832858815990912/8404761323'
      : 'ca-app-pub-8832858815990912/6800302514';

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <KeyboardAvoidingView
        style={styles.container}
        enabled={Platform.OS !== 'ios'}
        behavior="height"
        keyboardVerticalOffset={0}
      >
        {showPicker && Platform.OS === 'ios' && (
          <Modal transparent animationType="fade">
            <View style={styles.modalOverlay}>
              <View style={styles.pickerContainer}>
                <DateTimePicker
                  value={tempDate || (() => {
                    const [year, month, day] = currentDate.split('-').map(Number);
                    return new Date(year, month - 1, day);
                  })()}
                  mode="date"
                  display="inline"
                  onChange={onDateChange}
                />
                <TouchableOpacity onPress={confirmIOSDate} style={styles.doneButton}>
                  <Text style={styles.doneButtonText}>Done</Text>
                </TouchableOpacity>
              </View>
            </View>
          </Modal>
        )}
        {showCameraModal && (
          <Modal transparent animationType="slide">
            <View style={styles.cameraModalOverlay}>
              <View style={styles.cameraContainer}>
                <CameraView
                  style={styles.cameraPreview}
                  facing="back"
                  onBarcodeScanned={hasScannedUpc ? undefined : handleUpcScanned}
                  barcodeScannerSettings={{
                    barcodeTypes: ['upc_a', 'upc_e', 'ean13', 'ean8'],
                  }}
                />

                <View style={styles.cameraTopBar}>
                  <TouchableOpacity
                    style={styles.cameraCloseButton}
                    onPress={closeUpcCamera}
                  >
                    <Ionicons name="close" size={24} color="#fff" />
                  </TouchableOpacity>
                </View>

                <View style={styles.cameraGuideContainer}>
                  <Text style={styles.cameraGuideText}>Align the UPC barcode inside the camera frame.</Text>
                </View>

                {isFetchingUpcData && (
                  <View style={styles.cameraLoadingOverlay}>
                    <ActivityIndicator size="large" color="#fff" />
                    <Text style={styles.cameraLoadingText}>Looking up nutrition data...</Text>
                  </View>
                )}
              </View>
            </View>
          </Modal>
        )}
        {showPicker && Platform.OS === 'android' && (
          <DateTimePicker
            value={(() => {
              const [year, month, day] = currentDate.split('-').map(Number);
              return new Date(year, month - 1, day);
            })()}
            mode="date"
            display="default"
            onChange={onDateChange}
          />
        )}
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: AD_BANNER_HEIGHT + adBottomOffset },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.header}>
            <TouchableOpacity onPress={openUpcCamera} style={styles.cameraButton}>
              <Ionicons name="camera-outline" size={22} color="#333" />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setShowPicker(true)} style={styles.dateButton}>
              <Text>Select Date: {currentDate}</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.title}>Foods for {currentDate}</Text>

          <View style={styles.form}>
            <TextInput
              placeholder="Food Name"
              placeholderTextColor="#333"
              value={name}
              onChangeText={handleNameChange}
              style={styles.input}
            />
            {showSuggestions && (
              <View style={styles.suggestionsContainer}>
                <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled">
                  {filteredSuggestions.map((item, index) => (
                    <TouchableOpacity
                      key={index}
                      style={styles.suggestionItem}
                      onPress={() => selectSuggestion(item)}
                    >
                      <Text>{item}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            )}
            <TextInput
              placeholder="Calories"
              placeholderTextColor="#333"
              value={calories}
              onChangeText={(text) => setCalories(text)}
              keyboardType="numeric"
              style={styles.input}
            />
            <TextInput
              placeholder="Protein (g)"
              placeholderTextColor="#333"
              value={protein}
              onChangeText={(text) => setProtein(sanitizeMacroInput(text))}
              keyboardType="numeric"
              style={styles.input}
              maxLength={6}
            />
            <TextInput
              placeholder="Carbohydrates (g)"
              placeholderTextColor="#333"
              value={carbs}
              onChangeText={(text) => setCarbs(sanitizeMacroInput(text))}
              keyboardType="numeric"
              style={styles.input}
              maxLength={6}
            />
            <TextInput
              placeholder="Fats (g)"
              placeholderTextColor="#333"
              value={fats}
              onChangeText={(text) => setFats(sanitizeMacroInput(text))}
              keyboardType="numeric"
              style={styles.input}
              maxLength={6}
            />
            <TextInput
              placeholder="Dietary Fiber (g)"
              placeholderTextColor="#333"
              value={fiber}
              onChangeText={(text) => setFiber(sanitizeMacroInput(text))}
              keyboardType="numeric"
              style={styles.input}
              maxLength={6}
            />
            <TouchableOpacity style={styles.addButton} onPress={handleAddFood}>
              <Text style={styles.addButtonText}>Add Food</Text>
            </TouchableOpacity>
            <View style={styles.caloriesBurnedContainer}>
              <Text style={styles.caloriesBurnedLabel}>Calories Burned Today:</Text>
              <View style={styles.caloriesBurnedControls}>
                <TextInput
                  placeholder="0"
                  value={caloriesBurned.toString()}
                  onChangeText={(text) => setCaloriesBurned(parseFloat(text) || 0)}
                  keyboardType="numeric"
                  style={styles.caloriesBurnedInput}
                  maxLength={5}
                  returnKeyType="done"
                  onSubmitEditing={Keyboard.dismiss}
                  blurOnSubmit
                />
                <TouchableOpacity
                  style={styles.caloriesBurnedDoneButton}
                  onPress={Keyboard.dismiss}
                >
                  <Text style={styles.caloriesBurnedDoneButtonText}>OK</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
          <View style={styles.totals}>
            <Text>Total Calories: {totalCalories} / {goals.calorieGoal}</Text>
            <Text>Calories to goal: {Math.max(0, remainingCalories)}</Text>
            <Text>Calories Burned: {burnedCalories}</Text>
            <Text>Net Calories: {totalCalories - burnedCalories > 0 ? '+' : ''}{totalCalories - burnedCalories}</Text>
            <Text>Total Protein: {totalProtein}g / {goals.proteinGoal}g</Text>
            <Text>Protein Calorie Percentage: {proteinCaloriePercentage}%</Text>
            <Text>Total Carbs: {totalCarbs}g / {goals.carbsGoal}g</Text>
            <Text>Total Fats: {totalFats}g / {goals.fatsGoal}g</Text>
            <Text>Total Fiber: {totalFiber}g / {goals.fiberGoal ?? 30}g</Text>
          </View>

          <Text style={styles.foodsConsumedLabel}>Foods consumed today:</Text>
          {foods.map((item, index) => (
            <View key={index} style={styles.foodItem}>
              <View style={styles.foodItemContent}>
                <Text>{item.name}</Text>
                <Text>Calories: {item.calories}</Text>
                <Text>Protein: {item.protein}g</Text>
                <Text>Carbs: {item.carbs || 0}g</Text>
                <Text>Fats: {item.fats || 0}g</Text>
                <Text>Fiber: {item.fiber || 0}g</Text>
              </View>
              <TouchableOpacity onPress={() => removeFood(index)} style={styles.removeButton}>
                <Ionicons name="trash" size={20} color="#666" />
              </TouchableOpacity>
            </View>
          ))}

        </ScrollView>
          <View style={[styles.adBanner, { bottom: adBottomOffset }]}> 
          <BannerAd
            unitId={bannerUnitId}
            //unitId={TestIds.BANNER} //For testing purposes
            size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
            requestOptions={{
              requestNonPersonalizedAdsOnly: true,
            }}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#333' },
  container: { flex: 1, backgroundColor: '#eee', minHeight: '100%', paddingTop: 10 },
  scrollView: { flex: 1 },
  scrollContent: { paddingHorizontal: 20, paddingTop: 20 },
  header: { 
    flexDirection: 'row', 
    alignItems: 'center',
    marginBottom: 20,
    marginTop: 10,
    justifyContent: 'center'
  },
  cameraButton: {
    width: 42,
    height: 42,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ddd',
    marginRight: 10,
  },
  dateButton: { padding: 10, backgroundColor: '#ddd' },
  cameraModalOverlay: {
    flex: 1,
    backgroundColor: '#000',
    justifyContent: 'center',
  },
  cameraContainer: {
    flex: 1,
    backgroundColor: '#000',
  },
  cameraPreview: {
    flex: 1,
  },
  cameraTopBar: {
    position: 'absolute',
    top: 60,
    right: 20,
  },
  cameraCloseButton: {
    backgroundColor: 'rgba(0,0,0,0.5)',
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraGuideContainer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 80,
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  cameraGuideText: {
    color: '#fff',
    fontSize: 16,
    textAlign: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  cameraLoadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraLoadingText: {
    color: '#fff',
    marginTop: 10,
    fontWeight: 'bold',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  pickerContainer: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    marginHorizontal: 16,
  },
  doneButton: {
    marginTop: 12,
    backgroundColor: '#2196F3',
    paddingVertical: 10,
    paddingHorizontal: 40,
    borderRadius: 8,
  },
  doneButtonText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 16,
  },
  title: { fontSize: 18, fontWeight: 'bold', marginBottom: 10, textAlign: 'center' },
  foodItem: { 
    padding: 10, 
    borderBottomWidth: 1, 
    borderColor: '#ccc',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  foodItemContent: {
    flex: 1,
  },
  removeButton: {
    padding: 8,
    borderRadius: 5,
  },
  form: { marginTop: 20, marginBottom: 10 },
  input: { borderWidth: 1, borderColor: '#ccc', padding: 10, marginBottom: 10 },
  caloriesBurnedContainer: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    marginBottom: 0,
    justifyContent: 'space-between'
  },
  caloriesBurnedLabel: { 
    fontSize: 14, 
    fontWeight: 'bold', 
    color: '#333',
    flex: 1
  },
  caloriesBurnedControls: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 10,
  },
  caloriesBurnedInput: { 
    borderWidth: 1, 
    borderColor: '#ccc', 
    padding: 10, 
    width: 120,
    textAlign: 'center',
  },
  caloriesBurnedDoneButton: {
    marginLeft: 8,
    backgroundColor: '#2196F3',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 8,
  },
  caloriesBurnedDoneButtonText: {
    color: '#fff',
    fontWeight: 'bold',
  },
  suggestionsContainer: { 
    maxHeight: 150, 
    borderWidth: 1, 
    borderColor: '#ccc', 
    borderTopWidth: 0,
    backgroundColor: '#fff',
    marginBottom: 10,
    overflow: 'hidden'
  },
  suggestionItem: { 
    padding: 10, 
    borderBottomWidth: 1, 
    borderColor: '#eee' 
  },
  addButton: {
    backgroundColor: '#2196F3',
    padding: 14,
    borderRadius: 8,
    alignItems: 'center',
    marginBottom: 10,
  },
    foodsConsumedLabel: { 
    fontSize: 16, 
    fontWeight: 'bold', 
    color: '#333',
    flex: 1,
    marginTop: 15,
    borderTopWidth: 1,
    borderColor: '#ccc',
    paddingTop: 10,
  },

  addButtonText: { color: '#fff', fontWeight: 'bold', fontSize: 15 },
  totals: { marginTop: 20 },
  adBanner: {
    height: AD_BANNER_HEIGHT,
    width: '100%',
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderTopWidth: 1,
    borderColor: '#bbb',
    position: 'absolute',
  },
});

export default HomeScreen;