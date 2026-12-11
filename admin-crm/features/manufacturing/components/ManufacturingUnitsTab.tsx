import { AppText as Text } from './../../../components/AppText';
import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { Radius, Typography, Spacing } from '../../../constants/theme';
import { createStyles } from '../manufacturingStyles';
import { WorkspaceButton } from '../../../components/WorkspaceButton';

interface Props {
  manufacturingUnits: any[];
  onAddUnit: () => void;
}

const ManufacturingUnitsTab = React.memo(function ManufacturingUnitsTab({
  manufacturingUnits, onAddUnit
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  return (
    <View style={styles.tabContent}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.compact }}>
        <View>
          <Text style={{ ...Typography.h3, fontWeight: '600', color: colors.text.primary }}>Manufacturing Facilities & Units</Text>
          <Text style={{ ...Typography.caption, color: colors.text.secondary, marginTop: Spacing.xxs }}>
            Directory of manufacturing factories, units, and plant facilities ({manufacturingUnits.length} configured)
          </Text>
        </View>

        <WorkspaceButton label="Define New Unit" icon="add-circle-outline" onPress={onAddUnit} />
      </View>

      {manufacturingUnits.length > 0 ? (
        <View style={{ gap: Spacing.compact }}>
          {manufacturingUnits.map(unit => (
            <View key={unit._id} style={[styles.card, { padding: Spacing.md, borderLeftColor: colors.primary, borderLeftWidth: 4 }]}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.sm }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.snug }}>
                  <View style={{ width: 36, height: 36, borderRadius: Radius.xl, backgroundColor: colors.primary + '15', alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name="business" size={18} color={colors.primary} />
                  </View>
                  <View>
                    <Text style={{ ...Typography.h3, fontWeight: '600', color: colors.text.primary }}>{unit.name}</Text>
                    <Text style={{ ...Typography.caption, color: colors.text.secondary, marginTop: Spacing.xxs }}>
                      Code: <Text style={{ fontWeight: '600', color: colors.primary }}>{unit.code || 'N/A'}</Text>
                    </Text>
                  </View>
                </View>

                <View style={{ backgroundColor: colors.success + '15', paddingHorizontal: Spacing.snug, paddingVertical: Spacing.xs, borderRadius: Radius.sm }}>
                  <Text style={{ ...Typography.eyebrow, color: colors.success }}>Operational</Text>
                </View>
              </View>

              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md, backgroundColor: colors.bg.secondary, padding: Spacing.compact, borderRadius: Radius.md, marginTop: Spacing.sm }}>
                <View style={{ flex: 1, minWidth: 140 }}>
                  <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>Location / address</Text>
                  <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary, marginTop: Spacing.xxs }}>
                    {[unit.addressLine1, unit.city, unit.state, unit.pincode].filter(Boolean).join(', ') || 'No address specified'}
                  </Text>
                </View>

                {unit.contactPerson ? (
                  <View style={{ flex: 1, minWidth: 120 }}>
                    <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>Facility contact</Text>
                    <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary, marginTop: Spacing.xxs }}>
                       {unit.contactPerson} {unit.phone ? `(${unit.phone})` : ''}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>
          ))}
        </View>
      ) : (
        <View style={styles.emptyContainer}>
          <Ionicons name="business-outline" size={48} color={colors.text.secondary} />
          <Text style={styles.emptyText}>No manufacturing units defined yet.</Text>
          <WorkspaceButton label="Define First Unit" icon="add" onPress={onAddUnit} style={{ marginTop: Spacing.compact }} />
        </View>
      )}
    </View>
  );
});
export default ManufacturingUnitsTab;
