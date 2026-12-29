import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { LogBox, useColorScheme } from 'react-native';

import { AuthProvider, useAuth } from '@/auth/AuthProvider';
import { colors, plain } from '@/theme';
import { applySavedMode } from '@/ui/appearance';

// Expected: a new account starts on the name page, and the app reopens to change its dark color.
LogBox.ignoreLogs(['Expo Router skipped the anchor', 'with no listeners registered']);
SplashScreen.preventAutoHideAsync();
void applySavedMode();

// The system's own headers and back buttons take their colours from here.
const navigation = (mode: 'light' | 'dark') => {
  const base = mode === 'dark' ? DarkTheme : DefaultTheme;
  return {
    ...base,
    colors: { ...base.colors, primary: plain(colors.brand, mode), background: plain(colors.canvas, mode), card: plain(colors.canvas, mode), text: plain(colors.ink, mode), border: plain(colors.edge, mode) },
  };
};
const THEMES = { light: navigation('light'), dark: navigation('dark') };

function Routes({ mode }: { mode: 'light' | 'dark' }) {
  const { status } = useAuth();
  useEffect(() => {
    if (status !== 'loading') SplashScreen.hideAsync();
  }, [status]);
  if (status === 'loading') return null;

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas }, statusBarStyle: mode === 'dark' ? 'light' : 'dark' }}>
      <Stack.Protected guard={status === 'signedIn'}>
        <Stack.Screen name="(signed-in)" />
      </Stack.Protected>
      <Stack.Protected guard={status === 'signedOut'}>
        <Stack.Screen name="(signed-out)" />
      </Stack.Protected>
      <Stack.Screen name="auth/callback" />
      <Stack.Screen name="invite/[token]" />
    </Stack>
  );
}

export default function RootLayout() {
  const mode = useColorScheme() === 'dark' ? 'dark' : 'light';
  return (
    <AuthProvider>
      <ThemeProvider value={THEMES[mode]}>
        <StatusBar style="auto" />
        <Routes mode={mode} />
      </ThemeProvider>
    </AuthProvider>
  );
}
