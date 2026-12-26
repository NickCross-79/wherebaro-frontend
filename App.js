import { NavigationContainer, useNavigationContainerRef } from '@react-navigation/native';
import { StatusBar, View, Text, Platform, AppState } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useEffect, useState } from 'react';
import * as NavigationBar from 'expo-navigation-bar';
import logger from './utils/logger';
import { WishlistProvider } from './contexts/WishlistContext';
import { InventoryProvider } from './contexts/InventoryContext';
import { AllItemsProvider } from './contexts/AllItemsContext';
import { UserActionsProvider } from './contexts/UserActionsContext';
import { NewVersionProvider } from './contexts/NewVersionContext';
import { initializeDatabase, storageHelpers } from './utils/storage';
import { getNotificationSettings } from './utils/userStorage';
import { registerForPushNotifications } from './services/api';
import { fetchMinVersion, isVersionOutdated } from './services/versionService';
import { checkForOtaUpdate } from './services/otaUpdateService';
import CHANGELOG from './constants/changelog.json';
import AppNavigator, { getIsItemDetailActive } from './navigation/AppNavigator';
import ForceUpdateScreen from './screens/ForceUpdateScreen';
import styles from './styles/App.styles';
import { colors } from './constants/theme';

const APP_VERSION = CHANGELOG[0]?.version ?? '1.2.0';

export default function App() {
  const [dbInitialized, setDbInitialized] = useState(false);
  const [isItemDetailActive, setIsItemDetailActive] = useState(false);
  const [forceUpdate, setForceUpdate] = useState(false);
  const navigationRef = useNavigationContainerRef();

  useEffect(() => {
    if (Platform.OS === 'android') {
      NavigationBar.setBackgroundColorAsync(colors.surface);
      NavigationBar.setButtonStyleAsync('light');
      NavigationBar.setVisibilityAsync('visible');
    }
  }, []);

  useEffect(() => {
    // Default expo-updates behavior only checks on a cold start, so also
    // check whenever the app is foregrounded — the update downloads
    // silently and applies on the next launch.
    checkForOtaUpdate();

    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        checkForOtaUpdate();
      }
    });

    return () => subscription.remove();
  }, []);

  useEffect(() => {
    // Nothing here may hold up the app on the network: only local storage has to
    // be ready before the first screen. If this version turns out to be too old,
    // the update screen replaces the app when the answer arrives.
    fetchMinVersion().then((minVersion) => {
      if (isVersionOutdated(APP_VERSION, minVersion)) setForceUpdate(true);
    });

    const initializeApp = async () => {
      try {
        await initializeDatabase();
        const deviceUID = await storageHelpers.getOrCreateUID();
        logger.log('Device UID:', deviceUID.substring(0, 12) + '...');
      } catch (error) {
        logger.error('Error initializing app:', error);
      }
      setDbInitialized(true);

      try {
        // Re-register with the preferences the user actually chose. Calling this
        // with no arguments defaults to every alert type, which silently
        // re-subscribed anyone who had opted out whenever the push token changed
        // or the local "already registered" flag had been cleared. With both Baro
        // alerts off there is nothing to register — Settings unregisters the token
        // in that case, and wishlist alerts use their own local-only token.
        const { arrivalAlerts, departureAlerts } = await getNotificationSettings();
        if (arrivalAlerts || departureAlerts) {
          await registerForPushNotifications(arrivalAlerts, departureAlerts);
        }
      } catch (error) {
        logger.error('Error registering for notifications:', error);
      }
    };
    initializeApp();
  }, []);

  if (forceUpdate) {
    return <ForceUpdateScreen />;
  }

  if (!dbInitialized) {
    return (
      <View style={styles.loadingContainer}>
        <Text style={styles.loadingText}>Loading...</Text>
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={styles.flex}>
      <SafeAreaProvider>
        <UserActionsProvider>
        <NewVersionProvider>
        <WishlistProvider>
          <AllItemsProvider>
            <InventoryProvider>
              <StatusBar
                barStyle="light-content"
                backgroundColor={colors.surface}
                translucent={false}
              />
              <NavigationContainer
                ref={navigationRef}
                onStateChange={(state) => setIsItemDetailActive(getIsItemDetailActive(state))}
              >
                <AppNavigator isItemDetailActive={isItemDetailActive} />
              </NavigationContainer>
            </InventoryProvider>
          </AllItemsProvider>
        </WishlistProvider>
        </NewVersionProvider>
        </UserActionsProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

