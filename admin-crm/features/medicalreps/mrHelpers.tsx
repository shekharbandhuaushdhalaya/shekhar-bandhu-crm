import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { EmptyState } from '../../components/WorkspacePrimitives';
import { ResponsiveSelect } from '../../components/ResponsiveSelect';
import { Spacing } from '../../constants/theme';
import { useStyles } from '../../utils/themeContext';
import type { MedicalRepresentative } from '../../utils/api';
import { createStyles } from './medicalRepStyles';

export const categoryIcons: Record<string, keyof typeof Ionicons.glyphMap> = {
    travel: 'car-outline',
    food: 'fast-food-outline',
    stay: 'bed-outline',
    conveyance: 'bus-outline',
    stationery: 'document-text-outline',
    mobile: 'call-outline',
    misc: 'ellipsis-horizontal-circle-outline'
  };

interface MrSelectorProps {
  mrs: MedicalRepresentative[];
  selectedId?: string;
  onSelect: (id: string) => void;
  onAdd: () => void;
}

export function MrSelector({ mrs, selectedId, onSelect, onAdd }: MrSelectorProps) {
  const styles = useStyles(createStyles);
  const activeMRs = mrs.filter(m => m.isActive);
  if (activeMRs.length === 0) {
    return <EmptyState title={<>No active Medical Representatives found.</>} actionLabel="Add Representative" onAction={onAdd} />;
  }
  const groupedMRs = activeMRs.reduce((acc, m) => {
    const territory = m.territory || 'Headquarters';
    (acc[territory] ||= []).push({ value: m._id, label: m.name });
    return acc;
  }, {} as Record<string, { value: string; label: string }[]>);
  const groups = Object.keys(groupedMRs).sort().map(title => ({ title, options: groupedMRs[title] }));

  return (
    <View style={[styles.selectorWrapper, { marginBottom: Spacing.md, zIndex: 1000 }]}>
      <ResponsiveSelect
        label="Select medical representative"
        groups={groups}
        value={selectedId || ''}
        onChange={onSelect}
        placeholder="Search and select an MR..."
        searchable={true}
      />
    </View>
  );
}
