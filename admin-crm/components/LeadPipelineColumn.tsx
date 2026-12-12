import { formatMoneyCompact, formatNumber } from '../utils/format';
import React from 'react';
import { View, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { EmptyState } from './WorkspacePrimitives';
import { PressableOpacity as TouchableOpacity } from './PressableOpacity';
import { AppText as Text } from './AppText';
import { Spacing, Radius, STAGES, Stage, getStageColors, Typography } from '../constants/theme';
import { Contact } from '../utils/api';
import { useTheme } from '../utils/themeContext';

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
  const stageColors = getStageColors(colors);
  const stageColor = stageColors[stage];
  const stageValue = totalValue ?? contacts.reduce((sum, contact) => sum + contact.dealValue, 0);
  const stageCount = totalCount ?? contacts.length;
  const stageIdx = STAGES.indexOf(stage);

  return (
    <View style={{ width, flexShrink: 0, backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, borderTopWidth: 3, borderTopColor: stageColor, paddingBottom: Spacing.md, marginTop: Spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', padding: Spacing.lg, paddingBottom: Spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border }}>
        <View style={{ flex: 1 }}>
          <Text style={{ ...Typography.h3, fontWeight: '600', color: colors.text.primary }}>{stage.charAt(0).toUpperCase() + stage.slice(1)}</Text>
          <Text style={{ ...Typography.caption, color: colors.text.muted, marginTop: 2 }}>{stageCount} deals · {formatMoneyCompact(stageValue)}</Text>
        </View>
        <View style={{ width: 30, height: 30, borderRadius: Radius.lg, alignItems: 'center', justifyContent: 'center', backgroundColor: stageColor + '25' }}>
          <Text style={{ ...Typography.bodySm, fontWeight: '600', color: stageColor }}>{stageCount}</Text>
        </View>
      </View>
      <ScrollView
        style={{ flex: 1 }}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={300}
        onScroll={({ nativeEvent }) => {
          const { layoutMeasurement, contentOffset, contentSize } = nativeEvent;
          if (hasMore && layoutMeasurement.height + contentOffset.y >= contentSize.height - 160) onLoadMore?.();
        }}
      >
        {contacts.map(contact => {
          const card = (
            <View style={{ backgroundColor: colors.bg.primary, borderRadius: Radius.md, padding: Spacing.md, borderWidth: 1, borderColor: colors.border }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: Spacing.sm }}>
                <View style={{ width: 34, height: 34, borderRadius: Radius.xl, borderWidth: 2, borderColor: stageColor, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg.secondary }}>
                  <Text style={{ ...Typography.body, fontWeight: '600', color: colors.text.primary }}>{contact.name.charAt(0)}</Text>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }} numberOfLines={1}>{contact.name}</Text>
                  <Text style={{ ...Typography.caption, color: colors.text.secondary }} numberOfLines={1}>{contact.company}</Text>
                </View>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, marginBottom: Spacing.sm }}>
                <Ionicons name="cash-outline" size={12} color={colors.success} />
                <Text style={{ ...Typography.bodySm, color: colors.success, fontWeight: '600' }}>₹{formatNumber(contact.dealValue)}</Text>
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                {stageIdx > 0 ? (
                  <TouchableOpacity style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, paddingHorizontal: 10, paddingVertical: 5, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border }} onPress={() => onMoveContact(contact._id, STAGES[stageIdx - 1])}>
                    <Ionicons name="arrow-back" size={14} color={colors.text.muted} />
                    <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>{STAGES[stageIdx - 1].slice(0, 4).toUpperCase()}</Text>
                  </TouchableOpacity>
                ) : <View />}
                {stageIdx < STAGES.length - 1 ? (
                  <TouchableOpacity style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, paddingHorizontal: 10, paddingVertical: 5, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border }} onPress={() => onMoveContact(contact._id, STAGES[stageIdx + 1])}>
                    <Text style={{ ...Typography.eyebrow, color: stageColors[STAGES[stageIdx + 1]] }}>{STAGES[stageIdx + 1].slice(0, 4).toUpperCase()}</Text>
                    <Ionicons name="arrow-forward" size={14} color={stageColors[STAGES[stageIdx + 1]]} />
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          );
          return onClickContact ? (
            <TouchableOpacity key={contact._id} style={{ marginHorizontal: Spacing.md, marginTop: Spacing.sm }} onPress={() => onClickContact(contact)}>{card}</TouchableOpacity>
          ) : (
            <View key={contact._id} style={{ marginHorizontal: Spacing.md, marginTop: Spacing.sm }}>{card}</View>
          );
        })}
        {contacts.length === 0 && !loadingMore ? <EmptyState title="No deals" /> : null}
        {loadingMore ? <View style={{ padding: 12, alignItems: 'center' }}><Text style={{ ...Typography.caption, color: colors.text.muted }}>Loading more deals…</Text></View> : null}
      </ScrollView>
    </View>
  );
}