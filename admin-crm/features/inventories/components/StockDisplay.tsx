import { AppText as Text } from '../../../components/AppText';
import { Typography, Semibold } from '../../../constants/theme';
import { useTheme } from '../../../utils/themeContext';

const StockDisplay = ({ qtyBoxes, packing = 1, showSign = false, textStyle = {} }: any) => {
  const { colors } = useTheme();
  const totalPcs = Math.round(Math.abs(qtyBoxes) * packing);
  const isNegative = qtyBoxes < 0;
  const sign = isNegative ? '-' : (showSign ? '+' : '');
  const color = isNegative ? colors.danger : (totalPcs === 0 ? colors.text.muted : colors.success);
  return (
    <Text style={[textStyle, { color, ...Semibold }]}>
      {sign}{totalPcs} <Text style={Typography.caption}>Pcs</Text>
    </Text>
  );
};

export default StockDisplay;
