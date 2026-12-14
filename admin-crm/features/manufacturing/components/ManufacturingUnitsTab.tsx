import { AppText as Text } from './../../../components/AppText';
import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { Spacing } from '../../../constants/theme';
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
      <View style={styles.rowBetweenCenterMarginBottomCompact}>
        <View>
          <Text style={styles.h3Strong}>Manufacturing Facilities & Units</Text>
          <Text style={styles.captionColorSecondaryMarginTopXxs}>
            Directory of manufacturing factories, units, and plant facilities ({manufacturingUnits.length} configured)
          </Text>
        </View>

        <WorkspaceButton label="Define New Unit" icon="add-circle-outline" onPress={onAddUnit} />
      </View>

      {manufacturingUnits.length > 0 ? (
        <View style={styles.gapCompact}>
          {manufacturingUnits.map(unit => (
            <View key={unit._id} style={[styles.card, { padding: Spacing.lg }]}>
              <View style={styles.rowBetweenCenterMarginBottomSm}>
                <View style={styles.rowCenterGapSnug}>
                  <View style={styles.iconCircleAccent}>
                    <Ionicons name="business" size={18} color={colors.primary} />
                  </View>
                  <View>
                    <Text style={styles.h3Strong}>{unit.name}</Text>
                    <Text style={styles.captionColorSecondaryMarginTopXxs}>
                      Code: <Text style={styles.fontWeight600ColorPrimary}>{unit.code || 'N/A'}</Text>
                    </Text>
                  </View>
                </View>

                <View style={styles.successTag}>
                  <Text style={styles.eyebrowColorSuccess}>Operational</Text>
                </View>
              </View>

              <View style={styles.noteRow}>
                <View style={styles.fillMinWidth140}>
                  <Text style={styles.eyebrowMuted}>Location / address</Text>
                  <Text style={styles.bodySmFontWeight600ColorPrimaryMarginTopXxs}>
                    {[unit.addressLine1, unit.city, unit.state, unit.pincode].filter(Boolean).join(', ') || 'No address specified'}
                  </Text>
                </View>

                {unit.contactPerson ? (
                  <View style={styles.fillMinWidth120}>
                    <Text style={styles.eyebrowMuted}>Facility contact</Text>
                    <Text style={styles.bodySmFontWeight600ColorPrimaryMarginTopXxs}>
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
          <WorkspaceButton label="Define First Unit" icon="add" onPress={onAddUnit} style={styles.marginTopCompact} />
        </View>
      )}
    </View>
  );
});
export default ManufacturingUnitsTab;
