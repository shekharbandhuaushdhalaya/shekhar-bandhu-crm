import { StyleSheet } from 'react-native';
import { Spacing, Radius, Typography } from '../../constants/theme';

export const createStyles = () => StyleSheet.create({
  body: { padding: Spacing.xxl, gap: Spacing.xl, maxWidth: 720 },
  messageInput: { minHeight: 132, paddingTop: Spacing.md, textAlignVertical: 'top', borderRadius: Radius.md },
  hint: { ...Typography.caption },
});
