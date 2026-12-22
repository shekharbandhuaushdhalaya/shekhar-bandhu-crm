import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText as Text } from '../components/AppText';
import { Screen } from '../components/Screen';
import { WorkspaceButton } from '../components/WorkspaceButton';
import { SimpleHomeButton } from '../components/SimpleHomeButton';
import { SimpleHomeLanguageToggle } from '../components/SimpleHomeLanguageToggle';
import { NewBillFlow } from './guided/NewBillFlow';
import { MoneyReceivedFlow } from './guided/MoneyReceivedFlow';
import { useAuth } from '../utils/auth';
import { useStyles } from '../utils/themeContext';
import { LightColors, Semibold, Spacing, Typography } from '../constants/theme';
import { flowForButton, homeProfileFor, roleHomeFor, type HomeButton, type HomeFlow } from '../constants/roleHome';
import type { UiLanguage } from '../utils/api';

/**
 * The home a phone user gets: their role's jobs as large buttons, in their language.
 * It is a straight list, not a dashboard — no charts, no totals, no menu to open —
 * because the person holding this phone is serving a customer, not reading a report.
 */
export function SimpleHomeScreen({ language, saving, onChangeLanguage, onUseWorkspace }: {
  language: UiLanguage;
  saving: boolean;
  onChangeLanguage: (next: UiLanguage) => void;
  onUseWorkspace: () => void;
}) {
  const styles = useStyles(createStyles);
  const router = useRouter();
  const { user } = useAuth();
  const [active, setActive] = useState<HomeFlow | null>(null);

  const buttons = roleHomeFor(homeProfileFor(user));
  const copy = language === 'hi'
    ? { greeting: 'नमस्ते', ask: 'आज क्या करना है?', full: 'पूरा सिस्टम खोलें' }
    : { greeting: 'Hello', ask: 'What would you like to do?', full: 'Open the full workspace' };

  const open = (button: HomeButton) => {
    const flow = flowForButton(button);
    if (flow) setActive(flow);
    else router.push(button.route);
  };

  if (active === 'new-bill') {
    return <NewBillFlow language={language} onDone={() => setActive(null)} onClose={() => setActive(null)} />;
  }
  if (active === 'money-received') {
    return <MoneyReceivedFlow language={language} onDone={() => setActive(null)} onClose={() => setActive(null)} />;
  }

  return (
    <Screen padding="normal">
      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.header}>
          <View style={styles.greeting}>
            <Text style={styles.hello}>{`${copy.greeting}${user?.name ? `, ${user.name}` : ''}`}</Text>
            <Text style={styles.ask}>{copy.ask}</Text>
          </View>
          <SimpleHomeLanguageToggle value={language} onChange={onChangeLanguage} disabled={saving} />
        </View>

        <View style={styles.grid}>
          {buttons.map(button => (
            <SimpleHomeButton
              key={button.key}
              label={language === 'hi' ? button.hi : button.en}
              icon={button.icon}
              language={language}
              onPress={() => open(button)}
            />
          ))}
        </View>

        <WorkspaceButton label={copy.full} variant="ghost" onPress={onUseWorkspace} disabled={saving} />
      </ScrollView>
    </Screen>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  body: { gap: Spacing.xl, paddingVertical: Spacing.lg },
  header: { gap: Spacing.md },
  greeting: { gap: Spacing.xs },
  hello: { ...Typography.h1, ...Semibold, color: colors.text.primary },
  ask: { ...Typography.body, color: colors.text.secondary },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md },
});
