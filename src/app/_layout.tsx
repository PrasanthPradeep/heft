import { Stack, router, useSegments } from 'expo-router';
import Constants from 'expo-constants';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef } from 'react';
import { Alert, Linking } from 'react-native';

import { GearIcon, IconButton, Wordmark } from '@/components/ui';
import { Colors } from '@/constants/theme';
import {
  fetchLatestReleaseVersion,
  isVersionNewer,
  RELEASES_URL,
} from '@/features/app-update/releaseCheck';
import { syncHealthConnect } from '@/features/health-connect/weightSync';
import { useReminderSync } from '@/features/reminders/useReminderSync';
import {
  PreferencesProvider,
  usePreferences,
} from '@/features/settings/preferences';

/** Sends first-time users to onboarding, and finished users away from it. */
function useOnboardingRedirect(ready: boolean, completed: boolean) {
  const segments = useSegments();

  useEffect(() => {
    if (!ready) return;
    const inOnboarding = segments[0] === 'onboarding';

    if (!completed && !inOnboarding) {
      router.replace('/onboarding');
    } else if (completed && inOnboarding) {
      router.replace('/');
    }
  }, [ready, completed, segments]);
}

/**
 * Runs once after preferences load when Health Connect was already selected.
 * New connections sync in their connection flow after persisting the mode.
 * Synchronisation failures are non-fatal; the UI reads whatever is cached.
 */
function useLaunchSync(ready: boolean, storageMode: string) {
  const hasSynced = useRef(false);

  useEffect(() => {
    if (!ready || hasSynced.current) return;
    hasSynced.current = true;
    if (storageMode !== 'health-connect') return;
    syncHealthConnect().catch(() => {
      // Ignore: a manual Sync now action is always available in Settings.
    });
  }, [ready, storageMode]);
}

function useReleaseUpdateCheck() {
  const hasChecked = useRef(false);

  useEffect(() => {
    if (hasChecked.current) return;
    hasChecked.current = true;

    const installedVersion = Constants.expoConfig?.version;
    if (!installedVersion) {
      console.warn('Could not check for app updates: installed version is missing.');
      return;
    }

    fetchLatestReleaseVersion()
      .then((latestVersion) => {
        if (!isVersionNewer(latestVersion, installedVersion)) return;

        Alert.alert(
          'Update available',
          `Heft ${latestVersion} is available. You are using version ${installedVersion}. Download the latest release for the newest improvements and fixes.`,
          [
            { text: 'Not now', style: 'cancel' },
            {
              text: 'View update',
              onPress: () => {
                Linking.openURL(RELEASES_URL).catch((error: unknown) => {
                  console.error('Could not open the Heft release page:', error);
                  Alert.alert(
                    'Could not open release page',
                    `Please visit ${RELEASES_URL} to download the update.`
                  );
                });
              },
            },
          ]
        );
      })
      .catch((error: unknown) => {
        console.warn('Could not check for app updates:', error);
      });
  }, []);
}

function AppNavigator() {
  const { ready, preferences } = usePreferences();
  useReleaseUpdateCheck();
  useOnboardingRedirect(ready, preferences.onboardingCompleted);
  useLaunchSync(ready, preferences.storageMode);
  useReminderSync(ready, preferences);

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: Colors.background },
        headerTintColor: Colors.text,
        headerTitleStyle: { fontWeight: '700' },
        contentStyle: { backgroundColor: Colors.background },
      }}>
      <Stack.Screen name="onboarding" options={{ headerShown: false }} />
      <Stack.Screen
        name="index"
        options={{
          // `title` still drives the back-button label on deeper screens.
          title: 'Heft',
          headerTitleAlign: 'left',
          headerTitle: () => <Wordmark />,
          headerRight: () => (
            <IconButton
              accessibilityLabel="Settings"
              testID="header-settings"
              onPress={() => router.push('/settings')}>
              <GearIcon />
            </IconButton>
          ),
        }}
      />
      <Stack.Screen name="add-weight" options={{ title: 'Add weight' }} />
      <Stack.Screen name="history" options={{ title: 'History' }} />
      <Stack.Screen name="water" options={{ title: 'Water' }} />
      <Stack.Screen name="insights" options={{ title: 'Insights' }} />
      <Stack.Screen name="assistant" options={{ title: 'Assistant' }} />
      <Stack.Screen name="settings" options={{ title: 'Settings' }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <PreferencesProvider>
      <StatusBar style="dark" />
      <AppNavigator />
    </PreferencesProvider>
  );
}
