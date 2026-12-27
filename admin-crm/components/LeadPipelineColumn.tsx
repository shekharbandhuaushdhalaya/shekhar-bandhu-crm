import React from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { EmptyState } from './WorkspacePrimitives';
import { PressableOpacity as TouchableOpacity } from './PressableOpacity';
import { AppText as Text } from './AppText';
import { LightColors, NumericText, Radius, STAGES, Spacing, Stage, Typography, getStageColors, withAlpha } from '../constants/theme';
import { Contact } from '../utils/api';
import { useTheme, useStyles } from '../utils/themeContext';
import { usePermission } from '../utils/permissions';
import { Money } from '../components/Money';

interface LeadPipelineColumnProps {
  stage: Stage;
  contacts: Contact[];
  onMoveContact: (id: string, newStage: string) => void;
  onClickContact?: (contact: Contact) => void;
  width: number;
  totalCount?: number;
  totalValue?: number;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
}

export function LeadPipelineColumn({
  stage, contacts, onMoveContact, onClickContact, width, totalCount, totalValue,
  hasMore = false, loadingMore = false, onLoadMore,
}: LeadPipelineColumnProps) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const perm = usePermission();
  const canMove = perm.can('contact:edit');
  const stageColors = getStageColors(colors);
  const stageColor = stageColors[stage];
  const stageValue = totalValue ?? contacts.reduce((sum, contact) => sum + contact.dealValue, 0);
  const stageCount = totalCount ?? contacts.length;
  const stageIdx = STAGES.indexOf(stage);

  return (
    <View style={[styles.column, { width, borderTopColor: stageColor }]}>
      <View style={styles.columnHeader}>
        <View style={styles.fill}>
          <Text style={styles.h3Strong}>{stage.charAt(0).toUpperCase() + stage.slice(1)}</Text>
          <Text style={styles.columnMeta}>{stageCount} deals · <Money value={stageValue} abbreviate /></Text>
        </View>
        <View style={[styles.countBadge, { backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: withAlpha(stageColor, 0.145) }]}>
          <Text style={[styles.countText, { color: stageColor }]}>{stageCount}</Text>
        </View>
      </View>
      <ScrollView
        style={styles.fill}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={300}
        onScroll={({ nativeEvent }) => {
          const { layoutMeasurement, contentOffset, contentSize } = nativeEvent;
          if (hasMore && layoutMeasurement.height + contentOffset.y >= contentSize.height - 160) onLoadMore?.();
        }}
      >
        {contacts.map(contact => {
          const card = (
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <View style={[styles.avatar, { borderColor: stageColor }]}>
                  <Text style={styles.avatarText}>{contact.name.charAt(0)}</Text>
                </View>
                <View style={styles.cardText}>
                  <Text style={styles.cardName} numberOfLines={1}>{contact.name}</Text>
                  <Text style={styles.cardCompany} numberOfLines={1}>{contact.company}</Text>
                </View>
              </View>
              <View style={styles.dealRow}>
                <Ionicons name="cash-outline" size={12} color={colors.success} />
                <Money value={contact.dealValue} compact style={styles.amountValue} />
              </View>
              <View style={styles.cardActions}>
                {canMove && stageIdx > 0 ? (
                  <TouchableOpacity style={styles.moveButton} onPress={() => onMoveContact(contact._id, STAGES[stageIdx - 1])}>
                    <Ionicons name="arrow-back" size={14} color={colors.text.muted} />
                    <Text style={styles.moveLabel}>{STAGES[stageIdx - 1].slice(0, 4).toUpperCase()}</Text>
                  </TouchableOpacity>
                ) : <View />}
                {canMove && stageIdx < STAGES.length - 1 ? (
                  <TouchableOpacity style={styles.moveButton} onPress={() => onMoveContact(contact._id, STAGES[stageIdx + 1])}>
                    <Text style={[styles.moveLabel, { color: stageColors[STAGES[stageIdx + 1]] }]}>{STAGES[stageIdx + 1].slice(0, 4).toUpperCase()}</Text>
                    <Ionicons name="arrow-forward" size={14} color={stageColors[STAGES[stageIdx + 1]]} />
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          );
          return onClickContact ? (
            <TouchableOpacity key={contact._id} style={styles.cardSlot} onPress={() => onClickContact(contact)}>{card}</TouchableOpacity>
          ) : (
            <View key={contact._id} style={styles.cardSlot}>{card}</View>
          );
        })}
        {contacts.length === 0 && !loadingMore ? <EmptyState title="No deals" /> : null}
        {loadingMore ? <View style={styles.loadingRow}><Text style={styles.loadingText}>Loading more deals…</Text></View> : null}
      </ScrollView>
    </View>
  );
}
const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  column: {
    flexShrink: 0,
    marginTop: Spacing.sm,
    paddingBottom: Spacing.lg,
    backgroundColor: colors.bg.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderTopWidth: 3,
  },
  columnHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.xxl,
    paddingBottom: Spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
    columnMeta: { ...NumericText, ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs },
  countBadge: {
    width: 30,
    height: 30,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: { ...Typography.bodyStrong },
  fill: { flex: 1 },
  card: {
    padding: Spacing.lg,
    backgroundColor: colors.bg.primary,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginBottom: Spacing.sm },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: Radius.md,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg.secondary,
  },
  avatarText: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.primary },
  cardText: { flex: 1, minWidth: 0 },
  cardName: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.primary },
  cardCompany: { ...Typography.caption, color: colors.text.secondary },
  dealRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, marginBottom: Spacing.sm },
    cardActions: { flexDirection: 'row', justifyContent: 'space-between' },
  moveButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  moveLabel: { ...Typography.caption, color: colors.text.muted },
  cardSlot: { marginHorizontal: Spacing.lg, marginTop: Spacing.sm },
  loadingRow: { padding: Spacing.md, alignItems: 'center' },
  loadingText: { ...Typography.caption, color: colors.text.muted },
});
