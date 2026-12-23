import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppTextInput } from '../../components/AppTextInput';
import { ListRow } from '../../components/ListRow';
import { EmptyState } from '../../components/WorkspacePrimitives';
import { useStyles, useTheme } from '../../utils/themeContext';
import { LightColors, Radius, Spacing } from '../../constants/theme';
import type { UiLanguage } from '../../utils/api';
import { useCustomerOptions } from './useCustomerOptions';

/**
 * A customer by name, not by id. The payments route refuses a receipt without a party
 * id, so the flow asks the question the server can answer: search, tap the name.
 */
export function PartyPicker({ language, value, onPick }: {
  language: UiLanguage;
  value: string;
  onPick: (id: string, name: string) => void;
}) {
  const styles = useStyles(createStyles);
  const { colors } = useTheme();
  const [search, setSearch] = useState('');
  const { options, loading } = useCustomerOptions(search);
  const copy = language === 'hi'
    ? { placeholder: 'नाम या फोन से खोजें', none: 'कोई ग्राहक नहीं मिला', noneMessage: 'नाम के कुछ अक्षर लिखें।' }
    : { placeholder: 'Search by name or phone', none: 'No customer found', noneMessage: 'Type a few letters of the name.' };

  return (
    <View style={styles.body}>
      <AppTextInput
        value={search}
        onChangeText={setSearch}
        placeholder={copy.placeholder}
        accessibilityLabel={copy.placeholder}
        autoFocus
      />
      {options.length === 0 ? (
        loading ? null : <EmptyState icon="people-outline" title={copy.none} message={copy.noneMessage} compact />
      ) : (
        <View style={styles.list}>
          {options.map((option, index) => (
            <ListRow
              key={option.value}
              title={option.label}
              meta={option.description}
              leading={<Ionicons name="person-outline" size={18} color={colors.text.muted} />}
              trailing={value === option.value ? <Ionicons name="checkmark-circle" size={20} color={colors.primary} /> : undefined}
              onPress={() => onPick(option.value, option.label)}
              accessibilityLabel={option.label}
              last={index === options.length - 1}
            />
          ))}
        </View>
      )}
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  body: { gap: Spacing.md },
  list: { borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, paddingHorizontal: Spacing.md },
});
