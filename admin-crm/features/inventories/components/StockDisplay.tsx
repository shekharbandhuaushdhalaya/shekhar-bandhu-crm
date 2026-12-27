import { type StyleProp, type TextStyle } from 'react-native';
import { AppText as Text } from '../../../components/AppText';
import { Typography } from '../../../constants/theme';
import { useTheme } from '../../../utils/themeContext';

type StockDisplayProps = {
  qtyBoxes: number;
  packing?: number;
  showSign?: boolean;
  textStyle?: StyleProp<TextStyle>;
};

const StockDisplay = ({ qtyBoxes, packing = 1, showSign = false, textStyle }: StockDisplayProps) => {
  const { colors } = useTheme();
  const totalPcs = Math.round(Math.abs(qtyBoxes) * packing);
  const isNegative = qtyBoxes < 0;
  const sign = isNegative ? '-' : (showSign ? '+' : '');
  const color = isNegative ? colors.danger : (totalPcs === 0 ? colors.text.muted : colors.success);
  return (
    <Text style={[textStyle, { color, ...Typography.bodyStrong }]}>
      {sign}{totalPcs} <Text style={Typography.caption}>Pcs</Text>
    </Text>
  );
};

export default StockDisplay;
