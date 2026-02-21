import { APP_FONTS } from '@/lib/fonts';
import '@/global.css';

import { EmergencyDataProvider, useEmergencyData } from '@/lib/emergency-data-context';
import { NAV_THEME, THEME } from '@/lib/theme';
import { setSupabaseAccessTokenProvider } from '@/lib/supabase';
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
  const { isSignedIn, isLoaded, userId } = useAuth();

  React.useEffect(() => {
    if (isLoaded) {
      SplashScreen.hideAsync();
    }
  }, [isLoaded]);

  React.useEffect(() => {
    // Dev fallback: use Supabase anon role only (no Clerk JWT attached).
    setSupabaseAccessTokenProvider(null);

    return () => {
      setSupabaseAccessTokenProvider(null);
    };
  }, []);

  if (!isLoaded) {
    return null;
  }

  return (
    <EmergencyDataProvider userId={userId} isSignedIn={isSignedIn}>
      <AppStack colorScheme={colorScheme} isSignedIn={isSignedIn} />
    </EmergencyDataProvider>
  );
}

function AppStack({
  colorScheme,
  isSignedIn,
}: {
  colorScheme: 'light' | 'dark';
  isSignedIn: boolean | undefined;
}) {
  const { profile, loading, loaded, profileError } = useEmergencyData();
  const hasRequiredProfileData = Boolean(
    profile?.data.full_name?.trim() && profile?.data.aadhar_number?.trim()
  );
  const needsOnboarding = isSignedIn
    ? loaded && !profileError && !hasRequiredProfileData
    : false;

  if (isSignedIn && loading) {
    return null;
  }

  return (
    <Stack
      screenOptions={{
        contentStyle: { backgroundColor: THEME[colorScheme].background },
      }}>
      <Stack.Protected guard={!isSignedIn}>
        <Stack.Screen name="(auth)/sign-in" options={SIGN_IN_SCREEN_OPTIONS} />
        <Stack.Screen name="(auth)/sign-up" options={SIGN_UP_SCREEN_OPTIONS} />
        <Stack.Screen name="(auth)/reset-password" options={DEFAULT_AUTH_SCREEN_OPTIONS} />
        <Stack.Screen name="(auth)/forgot-password" options={DEFAULT_AUTH_SCREEN_OPTIONS} />
      </Stack.Protected>

      <Stack.Protected guard={Boolean(isSignedIn && needsOnboarding)}>
        <Stack.Screen name="onboarding" options={{ headerShown: false }} />
      </Stack.Protected>

      <Stack.Protected guard={Boolean(isSignedIn && !needsOnboarding)}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      </Stack.Protected>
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
