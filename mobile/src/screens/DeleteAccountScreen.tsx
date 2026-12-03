import { useMutation } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { Button, Text, TextInput } from 'react-native-paper';

import { apiErrorMessage } from '../api/auth';
import { deleteAccount } from '../api/users';
import Icon from '../components/Icon';
import { t, tf } from '../i18n';
import { useAuthStore } from '../store/authStore';
import { makeStyles, palette } from '../theme/theme';

/** The word the person types to confirm (EXCLUIR / DELETE). */
const confirmWord = () => t('deleteAccount.word');

/**
 * Configurações → Excluir conta. Says plainly what goes and what the gym keeps, asks
 * the person to type a word to confirm, then deletes the account and signs out.
 */
export default function DeleteAccountScreen() {
  const logout = useAuthStore((s) => s.logout);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const ready = typed.trim().toUpperCase() === confirmWord();

  const remove = useMutation({
    mutationFn: deleteAccount,
    // The server already ended every session: just forget this one.
    onSuccess: () => logout({ revoke: false }),
    onError: (e) => {
      const code = (e as AxiosError<{ code?: string }>)?.response?.data?.code;
      setError(code === 'LAST_GYM_OWNER' ? t('deleteAccount.lastOwner') : apiErrorMessage(e));
    },
  });

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.icon}>
          <Icon name="trash-can-outline" size={26} color={palette.primary} />
        </View>
        <Text style={styles.title}>{t('deleteAccount.title')}</Text>
        <Text style={styles.body}>{t('deleteAccount.intro')}</Text>

        <View style={styles.card}>
          {(['deleteAccount.goes.profile', 'deleteAccount.goes.trainings', 'deleteAccount.goes.social', 'deleteAccount.goes.signin'] as const).map(
            (key) => (
              <View key={key} style={styles.item}>
                <Icon name="close" size={16} color={palette.primary} />
                <Text style={styles.itemText}>{t(key)}</Text>
              </View>
            ),
          )}
        </View>
        <Text style={styles.note}>{t('deleteAccount.kept')}</Text>

        <Text style={styles.label}>{tf('deleteAccount.typeToConfirm', { word: confirmWord() })}</Text>
        <TextInput
          mode="outlined"
          value={typed}
          onChangeText={(v) => {
            setTyped(v);
            setError(null);
          }}
          autoCapitalize="characters"
          autoCorrect={false}
          placeholder={confirmWord()}
          outlineColor={palette.outline}
          activeOutlineColor={palette.primary}
          style={styles.input}
          accessibilityLabel={tf('deleteAccount.typeToConfirm', { word: confirmWord() })}
        />
        {error && <Text style={styles.error}>{error}</Text>}

        <Button
          mode="contained"
          buttonColor={palette.primary}
          textColor={palette.onPrimary}
          disabled={!ready || remove.isPending}
          loading={remove.isPending}
          onPress={() => remove.mutate()}
          style={styles.button}
          contentStyle={{ height: 48 }}>
          {t('deleteAccount.button')}
        </Button>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = makeStyles(() => ({
  container: { flex: 1, backgroundColor: palette.background },
  content: { padding: 20, paddingBottom: 48 },
  icon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: palette.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: { color: palette.textPrimary, fontSize: 22, fontWeight: 'bold', marginBottom: 8 },
  body: { color: palette.textSecondary, fontSize: 14, lineHeight: 20 },
  card: { backgroundColor: palette.surface, borderRadius: 14, padding: 14, gap: 10, marginTop: 16 },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  itemText: { color: palette.textPrimary, fontSize: 14, lineHeight: 20, flex: 1 },
  note: { color: palette.textSecondary, fontSize: 12, lineHeight: 18, marginTop: 10 },
  label: { color: palette.textPrimary, fontSize: 14, fontWeight: 'bold', marginTop: 24, marginBottom: 6 },
  input: { backgroundColor: palette.surface },
  error: { color: palette.primary, fontSize: 13, marginTop: 8 },
  button: { marginTop: 20, borderRadius: 12 },
}));
