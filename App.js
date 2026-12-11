import React, { useEffect } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createStackNavigator } from '@react-navigation/stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { PermissionsAndroid, Platform } from 'react-native';
import { DataProvider } from './DataContext';
import HomeScreen from './HomeScreen';
import PreferencesScreen from './PreferencesScreen';
import ManageDataScreen from './ManageDataScreen';
import SummaryScreen from './SummaryScreen';

const Tab = createBottomTabNavigator();
const PreferencesStack = createStackNavigator();

const PreferencesStackScreen = () => {
  return (
    <PreferencesStack.Navigator>
      <PreferencesStack.Screen
        name="PreferencesMain"
        component={PreferencesScreen}
        options={{ title: 'Preferences' }}
      />
      <PreferencesStack.Screen
        name="ManageData"
        component={ManageDataScreen}
        options={{ title: 'Manage Data' }}
      />
    </PreferencesStack.Navigator>
  );
};

export default function App() {
  useEffect(() => {
    if (Platform.OS !== 'android' || Platform.Version < 33) {
      return;
    }

    const timer = setTimeout(async () => {
      try {
        await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
        );
      } catch (error) {
        console.warn('Notification permission request failed:', error);
      }
    }, 600);

    return () => clearTimeout(timer);
  }, []);

  return (
    <DataProvider>
      <SafeAreaProvider>
        <NavigationContainer>
          <Tab.Navigator
            screenOptions={({ route }) => ({
              tabBarIcon: ({ focused, color, size }) => {
                let iconName;
                if (route.name === 'Home') {
                  iconName = focused ? 'home' : 'home-outline';
                } else if (route.name === 'Summary') {
                  iconName = focused ? 'grid' : 'grid-outline';
                } else if (route.name === 'Preferences') {
                  iconName = focused ? 'settings' : 'settings-outline';
                }
                return <Ionicons name={iconName} size={size} color={color} />;
              },
              headerShown: false,
            })}
          >
            <Tab.Screen name="Home" component={HomeScreen} />
            <Tab.Screen name="Summary" component={SummaryScreen} />
            <Tab.Screen name="Preferences" component={PreferencesStackScreen} />
          </Tab.Navigator>
        </NavigationContainer>
      </SafeAreaProvider>
    </DataProvider>
  );
}
