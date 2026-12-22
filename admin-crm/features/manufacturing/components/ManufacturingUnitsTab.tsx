import { AppText as Text } from './../../../components/AppText';
import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { Spacing } from '../../../constants/theme';
import { createStyles } from '../manufacturingStyles';
import { WorkspaceButton } from '../../../components/WorkspaceButton';
import type { ManufacturingUnit, Warehouse } from '../../../utils/api';

interface Props {
  manufacturingUnits: ManufacturingUnit[];
  warehouses: Warehouse[];
  onAddUnit: () => void;
  onCreateProductionHouse: (unit: ManufacturingUnit) => void;
  creatingHouseForUnitId?: string | null;
}

const ManufacturingUnitsTab = React.memo(function ManufacturingUnitsTab({
  manufacturingUnits, warehouses, onAddUnit, onCreateProductionHouse, creatingHouseForUnitId = null
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  return (
    <View style={styles.tabContent}>
      <View style={styles.unitsHeaderRow}>
        <View>
          <Text style={styles.h3Strong}>Manufacturing Facilities & Units</Text>
          <Text style={styles.captionSpaced}>
            Directory of manufacturing factories, units, and plant facilities ({manufacturingUnits.length} configured)
          </Text>
        </View>

        <WorkspaceButton label="Define new unit" icon="add-circle-outline" onPress={onAddUnit} />
      </View>

      {manufacturingUnits.length > 0 ? (
        <View style={styles.gapCompact}>
          {manufacturingUnits.map(unit => {
            const productionHouse = warehouses.find(warehouse =>
              warehouse.type === 'manufacturing' && String(warehouse.manufacturingUnitId || '') === String(unit._id));
            const creating = creatingHouseForUnitId === unit._id;
            return (
              <View key={unit._id} style={[styles.card, { padding: Spacing.lg }]}>
                <View style={styles.unitHeaderRow}>
                  <View style={styles.rowCenterGapSnug}>
                    <View style={styles.iconCircleAccent}>
                      <Ionicons name="business" size={18} color={colors.primary} />
                    </View>
                    <View>
                      <Text style={styles.h3Strong}>{unit.name}</Text>
                      <Text style={styles.captionSpaced}>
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
                    <Text style={styles.captionMuted}>Location / address</Text>
                    <Text style={styles.labelSemibold}>
                      {[unit.addressLine1, unit.city, unit.state, unit.pincode].filter(Boolean).join(', ') || 'No address specified'}
                    </Text>
                  </View>

                  {unit.contactPerson ? (
                    <View style={styles.fillMinWidth120}>
                      <Text style={styles.captionMuted}>Facility contact</Text>
                      <Text style={styles.labelSemibold}>
                         {unit.contactPerson} {unit.phone ? `(${unit.phone})` : ''}
                      </Text>
                    </View>
                  ) : null}
                </View>

                {productionHouse ? (
                  <View style={styles.noteRow}>
                    <View style={styles.fillMinWidth140}>
                      <Text style={styles.captionMuted}>Production house</Text>
                      <Text style={styles.labelSemibold}>{productionHouse.name}</Text>
                    </View>
                  </View>
                ) : (
                  <View style={styles.unitMissingHouse}>
                    <Ionicons name="alert-circle" size={16} color={colors.danger} />
                    <Text style={styles.unitMissingHouseText}>
                      No production house is mapped to this unit, so batches cannot be launched and raw materials have nowhere to land.
                    </Text>
                    <WorkspaceButton
                      label="Create production house"
                      icon="add-circle-outline"
                      size="sm"
                      variant="tint"
                      color={colors.primary}
                      loading={creating}
                      disabled={creating}
                      onPress={() => onCreateProductionHouse(unit)}
                    />
                  </View>
                )}
              </View>
            );
          })}
        </View>
      ) : (
        <View style={styles.emptyContainer}>
          <Ionicons name="business-outline" size={48} color={colors.text.secondary} />
          <Text style={styles.emptyText}>No manufacturing units defined yet.</Text>
          <WorkspaceButton label="Define first unit" icon="add" onPress={onAddUnit} style={styles.marginTopCompact} />
        </View>
      )}
    </View>
  );
});
export default ManufacturingUnitsTab;
