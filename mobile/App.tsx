import { NavigationContainer } from '@react-navigation/native';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { PaperProvider } from 'react-native-paper';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ErrorBoundary from './src/components/ErrorBoundary';
import { ShareIntentRoot } from './src/components/ShareIntentBridge';
import { PaperIcon } from './src/components/Icon';
import RootNavigator from './src/navigation/RootNavigator';
import { navigationRef } from './src/navigation/navigationRef';
import './src/offline/network';
import { CACHE_BUSTER, CACHE_MAX_AGE, asyncStoragePersister, queryClient } from './src/queryClient';
import { useAuthStore } from './src/store/authStore';
import { useLocaleStore } from './src/store/localeStore';
import { useThemeStore } from './src/store/themeStore';
import { navigationThemeFor, paperThemeFor } from './src/theme/theme';

export default function App() {
  const hydrate = useAuthStore((s) => s.hydrate);
  const hydrateLocale = useLocaleStore((s) => s.hydrate);
  const hydrateTheme = useThemeStore((s) => s.hydrate);
  const locale = useLocaleStore((s) => s.locale);
  const scheme = useThemeStore((s) => s.scheme);

  useEffect(() => {
    hydrate();
    hydrateLocale();
    hydrateTheme();
  }, [hydrate, hydrateLocale, hydrateTheme]);

  return (
    // Outermost, as expo-share-intent asks: videos shared from other apps arrive here.
    <ShareIntentRoot>
      <SafeAreaProvider>
        {/* The query cache is saved on the device, so screens show their last data
            offline and right after launch, then refresh when the network allows. */}
        <PersistQueryClientProvider
          client={queryClient}
          persistOptions={{
            persister: asyncStoragePersister,
            maxAge: CACHE_MAX_AGE,
            buster: CACHE_BUSTER,
            dehydrateOptions: { shouldDehydrateQuery: (query) => query.state.status === 'success' },
          }}>
          {/* Paper's buttons, chips and inputs draw the same line icons as the rest of the app. */}
          <PaperProvider theme={paperThemeFor(scheme)} settings={{ icon: PaperIcon }}>
            {/* Remount the tree on locale/scheme change so t() + themed styles re-read. */}
            <NavigationContainer ref={navigationRef} key={`${locale}-${scheme}`} theme={navigationThemeFor(scheme)}>
              <ErrorBoundary>
                <RootNavigator />
              </ErrorBoundary>
              <StatusBar style={scheme === 'light' ? 'dark' : 'light'} />
            </NavigationContainer>
          </PaperProvider>
        </PersistQueryClientProvider>
      </SafeAreaProvider>
    </ShareIntentRoot>
  );
}
