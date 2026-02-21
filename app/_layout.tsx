import { APP_FONTS } from '@/lib/fonts';
import '@/global.css';

import { NAV_THEME, THEME } from '@/lib/theme';
import { setSupabaseAccessTokenProvider } from '@/lib/supabase';
import { supabase } from '@/lib/supabase';
import { ClerkProvider, useAuth } from '@clerk/clerk-expo';
import { tokenCache } from '@clerk/clerk-expo/token-cache';
import { ThemeProvider } from '@react-navigation/native';
import { PortalHost } from '@rn-primitives/portal';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useColorScheme } from 'nativewind';
import * as React from 'react';

export {
  // Catch any errors thrown by the Layout component.
  ErrorBoundary,
} from 'expo-router';

export default function RootLayout() {
  const { colorScheme } = useColorScheme();
  const [fontsLoaded] = useFonts({
    [APP_FONTS.regular]: require('@/assets/fonts/SFProDisplay-Regular.otf'),
    [APP_FONTS.semibold]: require('@/assets/fonts/SFProDisplay-Semibold.otf'),
  });

  if (!fontsLoaded) {
    return null;
  }

  return (
    <ClerkProvider tokenCache={tokenCache}>
      <ThemeProvider value={NAV_THEME[colorScheme ?? 'light']}>
        <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} />
        <Routes colorScheme={colorScheme === 'dark' ? 'dark' : 'light'} />
        <PortalHost />
      </ThemeProvider>
    </ClerkProvider>
  );
}

SplashScreen.preventAutoHideAsync();

function Routes({ colorScheme }: { colorScheme: 'light' | 'dark' }) {
  const { isSignedIn, isLoaded, getToken, userId } = useAuth();
  const [needsOnboarding, setNeedsOnboarding] = React.useState<boolean | null>(null);

  React.useEffect(() => {
    if (isLoaded && (!isSignedIn || needsOnboarding !== null)) {
      SplashScreen.hideAsync();
    }
  }, [isLoaded, isSignedIn, needsOnboarding]);

  React.useEffect(() => {
    setSupabaseAccessTokenProvider(async () => {
      try {
        return await getToken({ template: 'supabase' });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (message.includes('No JWT template exists with name')) {
          return getToken();
        }
        throw error;
      }
    });

    return () => {
      setSupabaseAccessTokenProvider(null);
    };
  }, [getToken]);

  React.useEffect(() => {
    let cancelled = false;

    async function loadOnboardingState() {
      if (!isLoaded) return;
      if (!isSignedIn || !userId) {
        if (!cancelled) setNeedsOnboarding(false);
        return;
      }

      const [profileResult, contactsResult] = await Promise.all([
        supabase.from('profiles').select('user_id').eq('user_id', userId).maybeSingle(),
        supabase
          .from('emergency_contacts')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', userId),
      ]);

      const hasProfile = Boolean(profileResult.data?.user_id);
      const hasContacts = (contactsResult.count ?? 0) > 0;

      if (!cancelled) {
        setNeedsOnboarding(!(hasProfile && hasContacts));
      }
    }

    loadOnboardingState().catch(() => {
      if (!cancelled) setNeedsOnboarding(false);
    });

    return () => {
      cancelled = true;
    };
  }, [isLoaded, isSignedIn, userId]);

  if (!isLoaded || (isSignedIn && needsOnboarding === null)) {
    return null;
  }

  return (
    <Stack
      screenOptions={{
        contentStyle: { backgroundColor: THEME[colorScheme].background },
      }}>
      {/* Screens only shown when the user is NOT signed in */}
      <Stack.Protected guard={!isSignedIn}>
        <Stack.Screen name="(auth)/sign-in" options={SIGN_IN_SCREEN_OPTIONS} />
        <Stack.Screen name="(auth)/sign-up" options={SIGN_UP_SCREEN_OPTIONS} />
        <Stack.Screen name="(auth)/reset-password" options={DEFAULT_AUTH_SCREEN_OPTIONS} />
        <Stack.Screen name="(auth)/forgot-password" options={DEFAULT_AUTH_SCREEN_OPTIONS} />
      </Stack.Protected>

      {/* Screens only shown when the user IS signed in */}
      <Stack.Protected guard={isSignedIn && needsOnboarding === true}>
        <Stack.Screen name="onboarding" options={{ headerShown: false }} />
      </Stack.Protected>

      <Stack.Protected guard={isSignedIn && needsOnboarding === false}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="profile"
          options={{ title: '', headerShadowVisible: false, headerBackTitle: '' }}
        />
      </Stack.Protected>

      {/* Screens outside the guards are accessible to everyone (e.g. not found) */}
    </Stack>
  );
}

const SIGN_IN_SCREEN_OPTIONS = {
  headerShown: false,
  title: 'Sign in',
};

const SIGN_UP_SCREEN_OPTIONS = {
  presentation: 'modal',
  title: '',
  headerTransparent: true,
  gestureEnabled: false,
} as const;

const DEFAULT_AUTH_SCREEN_OPTIONS = {
  title: '',
  headerShadowVisible: false,
  headerTransparent: true,
};
