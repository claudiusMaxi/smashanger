/**
 * Smashanger Mobile App
 * Hardware-backed secure messaging for mobile devices
 */

import React, { useEffect, useLayoutEffect } from 'react';
import { StatusBar, Platform, Alert, Linking } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Provider } from 'react-redux';
import { PersistGate } from 'redux-persist/integration/react';
import Icon from 'react-native-vector-icons/MaterialIcons';
import { request, PERMISSIONS, check, RESULTS } from 'react-native-permissions';
import NetInfo from '@react-native-community/netinfo';

import { store, persistor } from './store';
import { LoadingScreen } from './components/LoadingScreen';
import { ErrorBoundary } from './components/ErrorBoundary';

// Screens
import { SplashScreen } from './screens/SplashScreen';
import { SetupScreen } from './screens/SetupScreen';
import { ChatListScreen } from './screens/ChatListScreen';
import { ChatScreen } from './screens/ChatScreen';
import { ContactsScreen } from './screens/ContactsScreen';
import { AddContactScreen } from './screens/AddContactScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { HardwareScreen } from './screens/HardwareScreen';
import { SecurityScreen } from './screens/SecurityScreen';

// Services
import { initializeApp } from './services/app';
import { bleManager } from './services/bluetooth';
import { networkManager } from './services/network';
import { notificationManager } from './services/notifications';

// Types
import type { RootStackParamList } from './types/navigation';

const Stack = createStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator();

const ChatStack = () => (
  <Stack.Navigator
    initialRouteName="ChatList"
    screenOptions={{
      headerStyle: {
        backgroundColor: '#1a1a1a',
      },
      headerTintColor: '#fff',
      headerTitleStyle: {
        fontWeight: 'bold',
      },
    }}
  >
    <Stack.Screen 
      name="ChatList" 
      component={ChatListScreen}
      options={{ 
        title: 'Smashanger',
        headerRight: () => (
          <Icon 
            name="add" 
            size={24} 
            color="#fff" 
            style={{ marginRight: 16 }}
          />
        )
      }}
    />
    <Stack.Screen 
      name="Chat" 
      component={ChatScreen}
      options={({ route }) => ({ 
        title: route.params?.contactName || 'Chat',
        headerBackTitle: 'Back'
      })}
    />
  </Stack.Navigator>
);

const ContactsStack = () => (
  <Stack.Navigator
    initialRouteName="Contacts"
    screenOptions={{
      headerStyle: {
        backgroundColor: '#1a1a1a',
      },
      headerTintColor: '#fff',
    }}
  >
    <Stack.Screen 
      name="Contacts" 
      component={ContactsScreen}
      options={{ 
        title: 'Contacts',
        headerRight: () => (
          <Icon 
            name="person-add" 
            size={24} 
            color="#fff" 
            style={{ marginRight: 16 }}
          />
        )
      }}
    />
    <Stack.Screen 
      name="AddContact" 
      component={AddContactScreen}
      options={{ title: 'Add Contact' }}
    />
  </Stack.Navigator>
);

const SettingsStack = () => (
  <Stack.Navigator
    initialRouteName="Settings"
    screenOptions={{
      headerStyle: {
        backgroundColor: '#1a1a1a',
      },
      headerTintColor: '#fff',
    }}
  >
    <Stack.Screen 
      name="Settings" 
      component={SettingsScreen}
      options={{ title: 'Settings' }}
    />
    <Stack.Screen 
      name="Hardware" 
      component={HardwareScreen}
      options={{ title: 'Hardware' }}
    />
    <Stack.Screen 
      name="Security" 
      component={SecurityScreen}
      options={{ title: 'Security' }}
    />
  </Stack.Navigator>
);

const MainTabs = () => (
  <Tab.Navigator
    screenOptions={({ route }) => ({
      tabBarIcon: ({ focused, color, size }) => {
        let iconName: string;

        if (route.name === 'ChatTab') {
          iconName = focused ? 'chat' : 'chat-bubble-outline';
        } else if (route.name === 'ContactsTab') {
          iconName = focused ? 'contacts' : 'contacts';
        } else if (route.name === 'SettingsTab') {
          iconName = focused ? 'settings' : 'settings';
        } else {
          iconName = 'circle';
        }

        return <Icon name={iconName} size={size} color={color} />;
      },
      tabBarActiveTintColor: '#007AFF',
      tabBarInactiveTintColor: 'gray',
      tabBarStyle: {
        backgroundColor: '#1a1a1a',
        borderTopColor: '#333',
      },
      headerShown: false,
    })}
  >
    <Tab.Screen 
      name="ChatTab" 
      component={ChatStack}
      options={{ tabBarLabel: 'Chats' }}
    />
    <Tab.Screen 
      name="ContactsTab" 
      component={ContactsStack}
      options={{ tabBarLabel: 'Contacts' }}
    />
    <Tab.Screen 
      name="SettingsTab" 
      component={SettingsStack}
      options={{ tabBarLabel: 'Settings' }}
    />
  </Tab.Navigator>
);

const AppNavigator = () => {
  return (
    <Stack.Navigator
      initialRouteName="Splash"
      screenOptions={{
        headerShown: false,
        gestureEnabled: false,
      }}
    >
      <Stack.Screen name="Splash" component={SplashScreen} />
      <Stack.Screen name="Setup" component={SetupScreen} />
      <Stack.Screen name="Main" component={MainTabs} />
    </Stack.Navigator>
  );
};

const App = () => {
  useLayoutEffect(() => {
    requestPermissions();
    initializeServices();
  }, []);

  const requestPermissions = async () => {
    try {
      if (Platform.OS === 'android') {
        // Android permissions
        const bluetoothScan = await request(PERMISSIONS.ANDROID.BLUETOOTH_SCAN);
        const bluetoothConnect = await request(PERMISSIONS.ANDROID.BLUETOOTH_CONNECT);
        const bluetoothAdvertise = await request(PERMISSIONS.ANDROID.BLUETOOTH_ADVERTISE);
        const locationFine = await request(PERMISSIONS.ANDROID.ACCESS_FINE_LOCATION);
        const camera = await request(PERMISSIONS.ANDROID.CAMERA);
        const notification = await request(PERMISSIONS.ANDROID.POST_NOTIFICATIONS);

        if (bluetoothScan !== RESULTS.GRANTED || bluetoothConnect !== RESULTS.GRANTED) {
          Alert.alert(
            'Bluetooth Required',
            'Bluetooth permissions are required for hardware communication.',
            [
              { text: 'Settings', onPress: () => Linking.openSettings() },
              { text: 'Cancel', style: 'cancel' }
            ]
          );
        }
      } else {
        // iOS permissions
        const bluetooth = await request(PERMISSIONS.IOS.BLUETOOTH_PERIPHERAL);
        const camera = await request(PERMISSIONS.IOS.CAMERA);
        const notification = await request(PERMISSIONS.IOS.NOTIFICATION);

        if (bluetooth !== RESULTS.GRANTED) {
          Alert.alert(
            'Bluetooth Required',
            'Bluetooth access is required for hardware communication.',
            [
              { text: 'Settings', onPress: () => Linking.openSettings() },
              { text: 'Cancel', style: 'cancel' }
            ]
          );
        }
      }
    } catch (error) {
      console.error('Permission request failed:', error);
    }
  };

  const initializeServices = async () => {
    try {
      // Initialize app services
      await initializeApp();
      
      // Initialize Bluetooth manager
      await bleManager.initialize();
      
      // Initialize network manager
      await networkManager.initialize();
      
      // Initialize notifications
      await notificationManager.initialize();

      // Set up network state monitoring
      NetInfo.addEventListener(state => {
        console.log('Network state changed:', state);
        networkManager.updateNetworkState(state);
      });

      console.log('App services initialized successfully');
    } catch (error) {
      console.error('Failed to initialize app services:', error);
      Alert.alert(
        'Initialization Error',
        'Failed to initialize some app services. Some features may not work properly.',
        [{ text: 'OK' }]
      );
    }
  };

  return (
    <Provider store={store}>
      <PersistGate loading={<LoadingScreen />} persistor={persistor}>
        <ErrorBoundary>
          <StatusBar
            barStyle="light-content"
            backgroundColor="#1a1a1a"
            translucent={false}
          />
          <NavigationContainer>
            <AppNavigator />
          </NavigationContainer>
        </ErrorBoundary>
      </PersistGate>
    </Provider>
  );
};

export default App;