import { formatMoneyAuto, formatPercent } from '../../utils/format';
import { PLATFORM_ACCENT } from '../../constants/socialBrand';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Campaign } from '../../utils/api';
import { useTheme, useStyles } from '../../utils/themeContext';
import { Panel } from '../../components/WorkspacePrimitives';
import { createStyles } from './dashboardStyles';
import { PLATFORM_LABELS } from './dashboardConstants';

const PLATFORMS = ['social_media', 'google', 'email', 'sms', 'whatsapp', 'other'];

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
  const profitTone = netProfit >= 0 ? styles.mkTextSuccess : styles.mkTextDanger;
  const platformTone = (platform: string) => (platform === 'email' ? colors.purple : (PLATFORM_ACCENT[platform] || colors.primary));

  return (
    <View style={styles.mkStack}>
      {error ? (
        <Panel title="Marketing analytics may be out of date" subtitle={error}>
          <TouchableOpacity onPress={onRetry} activeOpacity={0.7} style={styles.mkRetryBtn}>
            <Text style={styles.mkRetryText}>Retry</Text>
          </TouchableOpacity>
        </Panel>
      ) : null}

      <View style={styles.mkHero}>
        <View style={styles.mkHeroMain}>
          <View style={styles.mkHeroIcon}>
            <Ionicons name="pie-chart" size={20} color={colors.onPrimary} />
          </View>
          <View style={styles.mkHeroBody}>
            <Text style={styles.mkHeroTitle}>Marketing Financial ROI Analysis</Text>
            <Text style={styles.mkHeroSubtitle}>Compare campaign spends, yields, and net profits across channels</Text>
          </View>
        </View>
      </View>

      <View style={styles.mkCardRow}>
        <View style={styles.mkStatCard}>
          <Text style={styles.mkStatLabel}>Total Budget</Text>
          <Text style={styles.mkStatValue}>{formatCurrency(totalBudget)}</Text>
        </View>
        <View style={styles.mkStatCard}>
          <Text style={styles.mkStatLabel}>Total Spent</Text>
          <Text style={[styles.mkStatValue, styles.mkStatValueWarning]}>{formatCurrency(totalSpent)}</Text>
        </View>
        <View style={styles.mkStatCard}>
          <Text style={styles.mkStatLabel}>Revenue Yield</Text>
          <Text style={[styles.mkStatValue, styles.mkStatValueSuccess]}>{formatCurrency(totalRevenue)}</Text>
        </View>
      </View>

      <View style={styles.mkCardRow}>
        <View style={styles.mkMetricCard}>
          <Ionicons name="trending-up" size={24} color={netProfit >= 0 ? colors.success : colors.danger} />
          <View style={styles.mkMetricBody}>
            <Text style={styles.mkMetricLabel}>Net Yield Profit</Text>
            <Text style={[styles.mkMetricValue, profitTone]}>{formatCurrency(netProfit)}</Text>
          </View>
        </View>

        <View style={styles.mkMetricCard}>
          <Ionicons name="speedometer-outline" size={24} color={colors.primary} />
          <View style={styles.mkMetricBody}>
            <Text style={styles.mkMetricLabel}>Return on Spend (ROI)</Text>
            <Text style={[styles.mkMetricValue, styles.mkTextPrimary]}>{formatPercent(overallRoi)}</Text>
          </View>
        </View>

        <View style={styles.mkMetricCard}>
          <Ionicons name="people" size={24} color={colors.info} />
          <View style={styles.mkMetricBody}>
            <Text style={styles.mkMetricLabel}>Cost Per Lead (CAC)</Text>
            <Text style={[styles.mkMetricValue, styles.mkTextInfo]}>{formatCurrency(averageCac)}</Text>
          </View>
        </View>
      </View>

      <View style={styles.mkSection}>
        <Text style={styles.mkSectionTitle}>Yield Analysis by Channel</Text>
        <View style={styles.mkHeadRow}>
          <Text style={[styles.mkHeadCell, styles.mkHeadCellWide]}>Channel</Text>
          <Text style={[styles.mkHeadCell, styles.mkHeadCellNum]}>Spent</Text>
          <Text style={[styles.mkHeadCell, styles.mkHeadCellNum]}>Revenue</Text>
          <Text style={[styles.mkHeadCell, styles.mkHeadCellNum]}>ROI %</Text>
        </View>

        {PLATFORMS.map(platform => {
          const platformCampaigns = campaigns.filter(c => c.platform === platform);
          if (platformCampaigns.length === 0) return null;

          const spent = platformCampaigns.reduce((acc, c) => acc + c.spent, 0);
          const revenue = platformCampaigns.reduce((acc, c) => acc + c.analytics.revenue, 0);
          const profit = revenue - spent;
          const roi = spent > 0 ? (profit / spent) * 100 : 0;

          return (
            <View key={platform} style={styles.mkChannelRow}>
              <View style={styles.mkChannelName}>
                <View style={[styles.mkChannelDot, { backgroundColor: platformTone(platform) }]} />
                <Text style={styles.mkChannelLabel}>
                  {PLATFORM_LABELS[platform] || platform}
                </Text>
              </View>
              <Text style={styles.mkCellMuted}>{formatCurrency(spent)}</Text>
              <Text style={styles.mkCellSuccess}>{formatCurrency(revenue)}</Text>
              <Text style={[styles.mkCellRoi, profit >= 0 ? styles.mkTextSuccess : styles.mkTextDanger]}>
                {formatPercent(roi, 0)}
              </Text>
            </View>
          );
        })}
      </View>

      <View style={styles.mkTableStack}>
        <Text style={styles.mkTableTitle}>Campaign Financial Efficiency</Text>
        {campaigns.map(c => {
          const profit = c.analytics.revenue - c.spent;
          const roi = c.spent > 0 ? (profit / c.spent) * 100 : 0;

          return (
            <View key={c._id} style={styles.mkCampaignRow}>
              <View style={[styles.mkChannelDot, { backgroundColor: platformTone(c.platform) }]} />
              <View style={styles.mkCampaignBody}>
                <Text style={styles.mkCampaignName} numberOfLines={1}>{c.name}</Text>
                <Text style={styles.mkCampaignMeta}>Spent: {formatCurrency(c.spent)}</Text>
              </View>
              <View style={styles.mkCampaignValue}>
                <Text style={styles.mkCampaignRevenue}>+{formatCurrency(c.analytics.revenue)}</Text>
                <Text style={[styles.mkCampaignRoi, profit >= 0 ? styles.mkTextSuccess : styles.mkTextDanger]}>
                  ROI: {formatPercent(roi, 0)}
                </Text>
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}
