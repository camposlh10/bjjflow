import { useMutation } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { Button, Text, TextInput } from 'react-native-paper';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { apiErrorMessage, resendVerification, verifyEmail } from '../../api/auth';
import { changeEmail } from '../../api/users';
import Icon from '../../components/Icon';
import { t, tf } from '../../i18n';
import { useAuthStore } from '../../store/authStore';
import { makeStyles, palette } from '../../theme/theme';

const RESEND_SECONDS = 60;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Shown instead of the app while the account's email is unconfirmed: the person types
 * the 6-digit code we emailed at sign-up (or after an email change). They can ask for
 * another code once a minute, fix a mistyped address, or sign out.
 */
export default function VerifyEmailScreen() {
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const logout = useAuthStore((s) => s.logout);

  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // The code went out when the account was created, so the first resend waits too.
  const [wait, setWait] = useState(RESEND_SECONDS);
  const [fixing, setFixing] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [password, setPassword] = useState('');

  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  const confirm = useMutation({
    mutationFn: (value: string) => verifyEmail(value),
    onSuccess: (updated) => setUser({ ...user!, ...updated, emailVerified: true }),
    onError: (e) => {
      setNotice(null);
      setError(apiErrorMessage(e));
    },
  });

  const resend = useMutation({
    mutationFn: resendVerification,
    onSuccess: () => {
      setError(null);
      setNotice(t('verifyEmail.resent'));
      setWait(RESEND_SECONDS);
    },
    onError: (e) => setError(apiErrorMessage(e)),
  });

  const fix = useMutation({
    mutationFn: () => changeEmail(password, newEmail.trim()),
    onSuccess: () => {
      // The server emailed a code to the new address.
      setUser({ ...user!, email: newEmail.trim().toLowerCase(), emailVerified: false });
      setFixing(false);
      setNewEmail('');
      setPassword('');
      setCode('');
      setError(null);
      setNotice(t('verifyEmail.resent'));
      setWait(RESEND_SECONDS);
    },
    onError: (e) => setError(apiErrorMessage(e)),
  });

  const submit = (value: string) => {
    setCode(value);
    setError(null);
    if (value.length === 6 && !confirm.isPending) {
      confirm.mutate(value);
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { paddingTop: insets.top + 32 }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
        keyboardShouldPersistTaps="handled">
        <Animated.View entering={FadeInDown.duration(400)}>
          <View style={styles.icon}>
            <Icon name="email-check-outline" size={28} color={palette.primary} />
          </View>
          <Text variant="headlineMedium" style={styles.title}>
            {t('verifyEmail.title')}
          </Text>
          <Text variant="bodyLarge" style={styles.subtitle}>
            {tf('verifyEmail.subtitle', { email: user?.email ?? '' })}
          </Text>

          <TextInput
            mode="outlined"
            label={t('verifyEmail.code')}
            value={code}
            onChangeText={(v) => submit(v.replace(/[^0-9]/g, '').slice(0, 6))}
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoComplete="one-time-code"
            autoFocus
            maxLength={6}
            style={styles.codeInput}
            contentStyle={styles.codeText}
            accessibilityLabel={t('verifyEmail.code')}
          />
          {error && <Text variant="bodyMedium" style={styles.error}>{error}</Text>}
          {notice && !error && <Text variant="bodyMedium" style={styles.notice}>{notice}</Text>}

          <Button
            mode="contained"
            onPress={() => confirm.mutate(code)}
            disabled={code.length !== 6 || confirm.isPending}
            loading={confirm.isPending}
            contentStyle={styles.buttonContent}
            style={styles.submit}>
            {t('verifyEmail.confirm')}
          </Button>
          <Button
            mode="text"
            textColor={palette.textSecondary}
            onPress={() => resend.mutate()}
            disabled={wait > 0 || resend.isPending}>
            {wait > 0 ? tf('verifyEmail.resendIn', { s: wait }) : t('verifyEmail.resend')}
          </Button>
          <Text variant="bodySmall" style={styles.hint}>
            {t('verifyEmail.spam')}
          </Text>

          {fixing ? (
            <View style={styles.fixCard}>
              <TextInput
                mode="outlined"
                label={t('verifyEmail.newEmail')}
                value={newEmail}
                onChangeText={setNewEmail}
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                style={styles.input}
              />
              <TextInput
                mode="outlined"
                label={t('verifyEmail.password')}
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                style={styles.input}
              />
              <Button
                mode="outlined"
                onPress={() => fix.mutate()}
                disabled={!EMAIL_REGEX.test(newEmail.trim()) || password.length === 0 || fix.isPending}
                loading={fix.isPending}>
                {t('verifyEmail.changeEmail')}
              </Button>
              <Button mode="text" textColor={palette.textSecondary} onPress={() => setFixing(false)}>
                {t('verifyEmail.cancelChange')}
              </Button>
            </View>
          ) : (
            <Button mode="text" textColor={palette.textSecondary} onPress={() => setFixing(true)}>
              {t('verifyEmail.wrongEmail')}
            </Button>
          )}

          <Button mode="text" textColor={palette.textSecondary} onPress={() => logout()} style={styles.logout}>
            {t('verifyEmail.logout')}
          </Button>
        </Animated.View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = makeStyles(() => ({
  container: { flex: 1, backgroundColor: palette.background },
  content: { paddingHorizontal: 24 },
  icon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: palette.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: { color: palette.textPrimary, fontWeight: 'bold', marginBottom: 8 },
  subtitle: { color: palette.textSecondary, marginBottom: 24 },
  codeInput: { marginBottom: 4 },
  codeText: { fontSize: 24, letterSpacing: 8, fontWeight: 'bold' },
  error: { color: palette.primary, marginTop: 8 },
  notice: { color: palette.textSecondary, marginTop: 8 },
  submit: { marginTop: 16, marginBottom: 4 },
  buttonContent: { paddingVertical: 6 },
  hint: { color: palette.textSecondary, textAlign: 'center', marginBottom: 12 },
  fixCard: { backgroundColor: palette.surface, borderRadius: 14, padding: 14, marginTop: 8, gap: 4 },
  input: { marginBottom: 8, backgroundColor: palette.surface },
  logout: { marginTop: 12 },
}));
