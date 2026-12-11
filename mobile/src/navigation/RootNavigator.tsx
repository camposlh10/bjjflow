import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StyleSheet, View } from 'react-native';
import { ActivityIndicator } from 'react-native-paper';

import ForgotPasswordScreen from '../screens/auth/ForgotPasswordScreen';
import LogInScreen from '../screens/auth/LogInScreen';
import OnboardingScreen from '../screens/auth/OnboardingScreen';
import SignUpScreen from '../screens/auth/SignUpScreen';
import VerifyEmailScreen from '../screens/auth/VerifyEmailScreen';
import WelcomeScreen from '../screens/auth/WelcomeScreen';
import { useAuthStore } from '../store/authStore';
import { makeStyles, palette } from '../theme/theme';
import AppTabs from './AppTabs';

import SafeFade from '../components/SafeFade';

export type AuthStackParamList = {
  Welcome: undefined;
  Onboarding: undefined;
  SignUp: undefined;
  LogIn: undefined;
  ForgotPassword: undefined;
  VerifyEmail: undefined;
};

const AuthStack = createNativeStackNavigator<AuthStackParamList>();

export default function RootNavigator() {
  const hydrated = useAuthStore((s) => s.hydrated);
  const accessToken = useAuthStore((s) => s.accessToken);
  // Sessions saved by older builds have no flag: those accounts predate verification.
  const unverified = useAuthStore((s) => s.user?.emailVerified === false);

  if (!hydrated) {
    return (
      <View style={styles.splash}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  if (!accessToken) {
    return (
      <AuthStack.Navigator
        screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
        <AuthStack.Screen name="Welcome" component={WelcomeScreen} />
        <AuthStack.Screen name="Onboarding" component={OnboardingScreen} />
        <AuthStack.Screen name="SignUp" component={SignUpScreen} />
        <AuthStack.Screen name="LogIn" component={LogInScreen} />
        <AuthStack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
      </AuthStack.Navigator>
    );
  }

  if (unverified) {
    return (
      <AuthStack.Navigator screenOptions={{ headerShown: false }}>
        <AuthStack.Screen name="VerifyEmail" component={VerifyEmailScreen} />
      </AuthStack.Navigator>
    );
  }

  // Signing in fades the app in instead of cutting to it.
  return (
    <SafeFade duration={320} style={{ flex: 1 }}>
      <AppTabs />
    </SafeFade>
  );
}

const styles = makeStyles(() => ({
  splash: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.background,
  },
}));
