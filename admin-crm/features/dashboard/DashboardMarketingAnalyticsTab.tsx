import { formatMoneyAuto } from '../../utils/format';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, Typography } from '../../constants/theme';
import { Campaign } from '../../utils/api';
import { useTheme, useStyles } from '../../utils/themeContext';
import { Panel } from '../../components/WorkspacePrimitives';
import { createStyles } from './dashboardStyles';
import { PLATFORM_LABELS } from './dashboardConstants';

export default function DashboardMarketingAnalyticsTab({ campaigns, error, onRetry }: { campaigns: Campaign[]; error?: string | null; onRetry?: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  
  const formatCurrency = (v: number) => formatMoneyAuto((v || 0));

  const totalBudget = campaigns.reduce((acc, c) => acc + c.budget, 0);
  const totalSpent = campaigns.reduce((acc, c) => acc + c.spent, 0);
  const totalRevenue = campaigns.reduce((acc, c) => acc + c.analytics.revenue, 0);
  const netProfit = totalRevenue - totalSpent;
  const overallRoi = totalSpent > 0 ? (netProfit / totalSpent) * 100 : 0;
  const totalLeads = campaigns.reduce((acc, c) => acc + c.analytics.leads, 0);
  const averageCac = totalLeads > 0 ? totalSpent / totalLeads : 0;

  return (
    <View style={{ gap: Spacing.md }}>
      {error ? (
        <Panel title="Marketing analytics may be out of date" subtitle={error}>
          <TouchableOpacity onPress={onRetry} activeOpacity={0.7} style={{ alignSelf: 'flex-start', paddingVertical: Spacing.sm, paddingHorizontal: Spacing.compact }}>
            <Text style={{ ...Typography.bodySm, color: colors.primary, fontWeight: '600' }}>Retry</Text>
          </TouchableOpacity>
        </Panel>
      ) : null}
      {/* Marketing ROI Summary Header */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.primary + '10', padding: Spacing.airy, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.primary + '30' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.snug, flex: 1 }}>
          <View style={{ width: 36, height: 36, borderRadius: Radius.xl, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="pie-chart" size={20} color={colors.onPrimary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>Marketing Financial ROI Analysis</Text>
            <Text style={{ ...Typography.caption, color: colors.text.secondary }}>Compare campaign spends, yields, and net profits across channels</Text>
          </View>
        </View>
      </View>

      {/* ROI Cards */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.compact }}>
        <View style={{ flex: 1, minWidth: 140, backgroundColor: colors.bg.card, borderRadius: Radius.md, padding: Spacing.airy, borderWidth: 1, borderColor: colors.border, borderLeftWidth: 4, borderLeftColor: colors.primary }}>
          <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>Total Budget</Text>
          <Text style={{ ...Typography.h1, fontWeight: '600', color: colors.text.primary, marginTop: Spacing.xs }}>{formatCurrency(totalBudget)}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 140, backgroundColor: colors.bg.card, borderRadius: Radius.md, padding: Spacing.airy, borderWidth: 1, borderColor: colors.border, borderLeftWidth: 4, borderLeftColor: colors.warning }}>
          <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>Total Spent</Text>
          <Text style={{ ...Typography.h1, fontWeight: '600', color: colors.warning, marginTop: Spacing.xs }}>{formatCurrency(totalSpent)}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 140, backgroundColor: colors.bg.card, borderRadius: Radius.md, padding: Spacing.airy, borderWidth: 1, borderColor: colors.border, borderLeftWidth: 4, borderLeftColor: colors.success }}>
          <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>Revenue Yield</Text>
          <Text style={{ ...Typography.h1, fontWeight: '600', color: colors.success, marginTop: Spacing.xs }}>{formatCurrency(totalRevenue)}</Text>
        </View>
      </View>

      {/* ROI Metric Blocks */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.compact }}>
        <View style={{ flex: 1, minWidth: 180, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, padding: Spacing.airy }}>
          <Ionicons name="trending-up" size={24} color={netProfit >= 0 ? colors.success : colors.danger} />
          <View style={{ marginLeft: Spacing.snug }}>
            <Text style={{ ...Typography.eyebrow, color: colors.text.muted, fontWeight: '600' }}>Net Yield Profit</Text>
            <Text style={{ ...Typography.h3, fontWeight: '600', color: netProfit >= 0 ? colors.success : colors.danger, marginTop: Spacing.xxs }}>{formatCurrency(netProfit)}</Text>
          </View>
        </View>

        <View style={{ flex: 1, minWidth: 180, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, padding: Spacing.airy }}>
          <Ionicons name="speedometer-outline" size={24} color={colors.primary} />
          <View style={{ marginLeft: Spacing.snug }}>
            <Text style={{ ...Typography.eyebrow, color: colors.text.muted, fontWeight: '600' }}>Return on Spend (ROI)</Text>
            <Text style={{ ...Typography.h3, fontWeight: '600', color: colors.primary, marginTop: Spacing.xxs }}>{overallRoi.toFixed(1)}%</Text>
          </View>
        </View>

        <View style={{ flex: 1, minWidth: 180, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, padding: Spacing.airy }}>
          <Ionicons name="people" size={24} color={colors.info} />
          <View style={{ marginLeft: Spacing.snug }}>
            <Text style={{ ...Typography.eyebrow, color: colors.text.muted, fontWeight: '600' }}>Cost Per Lead (CAC)</Text>
            <Text style={{ ...Typography.h3, fontWeight: '600', color: colors.info, marginTop: Spacing.xxs }}>{formatCurrency(averageCac)}</Text>
          </View>
        </View>
      </View>

      {/* Yield Analysis by Channel */}
      <View style={{ backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, padding: Spacing.md }}>
        <Text style={{ ...Typography.body, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.compact }}>Yield Analysis by Channel</Text>
        <View style={{ flexDirection: 'row', paddingBottom: Spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border + '50', marginBottom: Spacing.sm }}>
          <Text style={{ ...Typography.caption, flex: 1.5, fontWeight: '600', color: colors.text.secondary }}>Channel</Text>
          <Text style={{ ...Typography.caption, flex: 1, fontWeight: '600', color: colors.text.secondary, textAlign: 'right' }}>Spent</Text>
          <Text style={{ ...Typography.caption, flex: 1, fontWeight: '600', color: colors.text.secondary, textAlign: 'right' }}>Revenue</Text>
          <Text style={{ ...Typography.caption, flex: 1, fontWeight: '600', color: colors.text.secondary, textAlign: 'right' }}>ROI %</Text>
        </View>

        {['social_media', 'google', 'email', 'sms', 'whatsapp', 'other'].map(platform => {
          const platformCampaigns = campaigns.filter(c => c.platform === platform);
          if (platformCampaigns.length === 0) return null;

          const spent = platformCampaigns.reduce((acc, c) => acc + c.spent, 0);
          const revenue = platformCampaigns.reduce((acc, c) => acc + c.analytics.revenue, 0);
          const profit = revenue - spent;
          const roi = spent > 0 ? (profit / spent) * 100 : 0;
          const platformColor = platform === 'social_media' ? '#1877f2' :
                                platform === 'google' ? '#ea4335' :
                                platform === 'email' ? colors.purple :
                                platform === 'whatsapp' ? '#25d366' : colors.primary;

          return (
            <View key={platform} style={{ flexDirection: 'row', paddingVertical: Spacing.snug, borderBottomWidth: 1, borderBottomColor: colors.border + '30', alignItems: 'center' }}>
              <View style={{ flex: 1.5, flexDirection: 'row', alignItems: 'center', gap: Spacing.tight }}>
                <View style={{ width: 8, height: 8, borderRadius: Radius.xs, backgroundColor: platformColor }} />
                <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>
                  {PLATFORM_LABELS[platform] || platform}
                </Text>
              </View>
              <Text style={{ ...Typography.caption, flex: 1, textAlign: 'right', color: colors.text.secondary }}>{formatCurrency(spent)}</Text>
              <Text style={{ ...Typography.caption, flex: 1, textAlign: 'right', color: colors.success, fontWeight: '600' }}>{formatCurrency(revenue)}</Text>
              <Text style={{ ...Typography.caption, flex: 1, textAlign: 'right', fontWeight: '600', color: profit >= 0 ? colors.success : colors.danger }}>
                {roi.toFixed(0)}%
              </Text>
            </View>
          );
        })}
      </View>

      {/* Campaign Financial Efficiency Table */}
      <View style={{ gap: Spacing.snug }}>
        <Text style={{ ...Typography.body, fontWeight: '600', color: colors.text.primary }}>Campaign Financial Efficiency</Text>
        {campaigns.map(c => {
          const profit = c.analytics.revenue - c.spent;
          const roi = c.spent > 0 ? (profit / c.spent) * 100 : 0;
          const platformColor = c.platform === 'social_media' ? '#1877f2' :
                                c.platform === 'google' ? '#ea4335' :
                                c.platform === 'email' ? colors.purple :
                                c.platform === 'whatsapp' ? '#25d366' : colors.primary;

          return (
            <View key={c._id} style={{ flexDirection: 'row', backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, borderLeftWidth: 4, borderLeftColor: platformColor, padding: Spacing.compact, justifyContent: 'space-between', alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }} numberOfLines={1}>{c.name}</Text>
                <Text style={{ ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xxs }}>Spent: {formatCurrency(c.spent)}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.success }}>+{formatCurrency(c.analytics.revenue)}</Text>
                <Text style={{ ...Typography.eyebrow, color: profit >= 0 ? colors.success : colors.danger, marginTop: Spacing.xxs }}>
                  ROI: {roi.toFixed(0)}%
                </Text>
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}
