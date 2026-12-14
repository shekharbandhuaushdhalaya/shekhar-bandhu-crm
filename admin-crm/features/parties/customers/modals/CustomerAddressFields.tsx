import { View, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../../../components/PressableOpacity';
import { FormField } from '../../../../components/FormField';
import { InputShell } from '../../../../components/InputShell';
import { useStyles, useTheme } from '../../../../utils/themeContext';
import { createStyles } from '../customerStyles';

export type PartyAddress = { street: string; pin: string; city: string; state: string };

type CustomerAddressFieldsProps = {
  billing: PartyAddress;
  shipping: PartyAddress;
  sameAsBilling: boolean;
  loadingBillingPin: boolean;
  loadingShippingPin: boolean;
  onChangeBilling: (patch: Partial<PartyAddress>) => void;
  onChangeShipping: (patch: Partial<PartyAddress>) => void;
  onBillingPinChange: (value: string) => void;
  onShippingPinChange: (value: string) => void;
  onToggleSameAsBilling: (checked: boolean) => void;
};

/** Billing and shipping address fields, with the PIN lookups that fill city and state. */
export function CustomerAddressFields({
  billing, shipping, sameAsBilling, loadingBillingPin, loadingShippingPin,
  onChangeBilling, onChangeShipping, onBillingPinChange, onShippingPinChange, onToggleSameAsBilling,
}: CustomerAddressFieldsProps) {
  const styles = useStyles(createStyles);
  const { colors } = useTheme();

  return (
    <>
      <View style={styles.formSectionHeader}><Text style={styles.formSectionTitle}>Billing Address (Lookup)</Text></View>

      <FormField label="Street Address">
        <InputShell icon="home-outline" placeholder="Shop/Office Number, Building, Area" placeholderTextColor={colors.text.muted} value={billing.street} onChangeText={street => onChangeBilling({ street })} />
      </FormField>

      <FormField label="PIN Code">
        <InputShell icon="location" placeholder="6-digit PIN code" placeholderTextColor={colors.text.muted} value={billing.pin} onChangeText={onBillingPinChange} keyboardType="numeric" maxLength={6} right={loadingBillingPin && <ActivityIndicator size="small" color={colors.primary} />} />
      </FormField>

      <FormField label="City (Auto-filled)">
        <InputShell icon="map" placeholder="City name" placeholderTextColor={colors.text.muted} value={billing.city} onChangeText={city => onChangeBilling({ city })} />
      </FormField>

      <FormField label="State / UT (Auto-filled)">
        <InputShell icon="map-outline" placeholder="State name" placeholderTextColor={colors.text.muted} value={billing.state} onChangeText={state => onChangeBilling({ state })} />
      </FormField>

      <View style={styles.formSectionHeader}><Text style={styles.formSectionTitle}>Shipping Address</Text></View>

      <TouchableOpacity
        style={styles.rowCenterMarginVerticalCompactGapSm}
        onPress={() => onToggleSameAsBilling(!sameAsBilling)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: sameAsBilling }}
      >
        <Ionicons name={sameAsBilling ? 'checkbox' : 'square-outline'} size={24} color={sameAsBilling ? colors.primary : colors.text.muted} />
        <Text style={styles.bodyStrong}>Shipping Address is same as Billing Address</Text>
      </TouchableOpacity>

      {!sameAsBilling && (
        <View>
          <FormField label="Street Address">
            <InputShell icon="home-outline" placeholder="Delivery address street details" placeholderTextColor={colors.text.muted} value={shipping.street} onChangeText={street => onChangeShipping({ street })} />
          </FormField>

          <FormField label="PIN Code">
            <InputShell icon="location" placeholder="Shipping PIN Code" placeholderTextColor={colors.text.muted} value={shipping.pin} onChangeText={onShippingPinChange} keyboardType="numeric" maxLength={6} right={loadingShippingPin && <ActivityIndicator size="small" color={colors.primary} />} />
          </FormField>

          <FormField label="City (Auto-filled)">
            <InputShell icon="map" placeholder="City name" placeholderTextColor={colors.text.muted} value={shipping.city} onChangeText={city => onChangeShipping({ city })} />
          </FormField>

          <FormField label="State / UT (Auto-filled)">
            <InputShell icon="map-outline" placeholder="State name" placeholderTextColor={colors.text.muted} value={shipping.state} onChangeText={state => onChangeShipping({ state })} />
          </FormField>
        </View>
      )}
    </>
  );
}
