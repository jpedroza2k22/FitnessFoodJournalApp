import React, { useEffect, useState } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createStackNavigator } from '@react-navigation/stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { PermissionsAndroid, Platform } from 'react-native';
import { DataProvider } from './DataContext';
import HomeScreen from './HomeScreen';
import PreferencesScreen from './PreferencesScreen';
import SummaryScreen from './SummaryScreen';
import LoginScreen from './LoginScreen';

const Tab = createBottomTabNavigator();
const PreferencesStack = createStackNavigator();

const PreferencesStackScreen = ({ onSignOut }) => {
  return (
    <PreferencesStack.Navigator>
      <PreferencesStack.Screen
        name="PreferencesMain"
        options={{ title: 'Preferences' }}
      >
        {(props) => <PreferencesScreen {...props} onSignOut={onSignOut} />}
      </PreferencesStack.Screen>
    </PreferencesStack.Navigator>
  );
};

export default function App() {
  const [user, setUser] = useState(null);
  const signOut = () => {
    user.session.clear();
    setUser(null);
  };

  useEffect(() => {
    if (!user || Platform.OS !== 'android' || Platform.Version < 33) {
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
  }, [user]);

  return (
    <SafeAreaProvider>
      {!user ? <LoginScreen onSignIn={setUser} /> : (
        <DataProvider key={user.id} userId={user.id} session={user.session} onSignOut={signOut}>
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
              <Tab.Screen name="Preferences">
                {() => <PreferencesStackScreen onSignOut={signOut} />}
              </Tab.Screen>
            </Tab.Navigator>
          </NavigationContainer>
        </DataProvider>
      )}
    </SafeAreaProvider>
  );
}
