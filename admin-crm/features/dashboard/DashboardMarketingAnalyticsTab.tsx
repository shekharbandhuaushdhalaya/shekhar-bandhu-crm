import { formatMoneyAuto, formatPercent } from '../../utils/format';
import { PLATFORM_ACCENT } from '../../constants/socialBrand';
import { View } from 'react-native';
import { Campaign } from '../../utils/api';
import { useTheme, useStyles } from '../../utils/themeContext';
import { EmptyState, MetricTile, Panel } from '../../components/WorkspacePrimitives';
import { DetailCell, DetailHeaderCell, DetailRow, DetailText } from '../../components/DetailTable';
import { createStyles } from './dashboardStyles';
import { PLATFORM_LABELS } from './dashboardConstants';
import { WorkspaceButton } from '../../components/WorkspaceButton';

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

  const platformTone = (platform: string) => (platform === 'email' ? colors.purple : (PLATFORM_ACCENT[platform] || colors.primary));

  const channels = PLATFORMS.map(platform => {
    const platformCampaigns = campaigns.filter(c => c.platform === platform);
    const spent = platformCampaigns.reduce((acc, c) => acc + c.spent, 0);
    const revenue = platformCampaigns.reduce((acc, c) => acc + c.analytics.revenue, 0);
    const profit = revenue - spent;
    return {
      platform,
      label: PLATFORM_LABELS[platform] || platform,
      count: platformCampaigns.length,
      spent,
      revenue,
      profit,
      roi: spent > 0 ? (profit / spent) * 100 : 0,
    };
  }).filter(channel => channel.count > 0);

  const retryPanel = error ? (
    <Panel title="Marketing analytics may be out of date" subtitle={error}>
      <WorkspaceButton label="Retry" onPress={onRetry} variant="secondary" />
    </Panel>
  ) : null;

  if (campaigns.length === 0) {
    return (
      <View style={styles.tabStack}>
        {retryPanel}
        <EmptyState
          icon="megaphone-outline"
          title="No campaigns recorded"
          message="Once a campaign logs spend and revenue, its return on spend appears here."
        />
      </View>
    );
  }

  return (
    <View style={styles.tabStack}>
      {retryPanel}

      <View style={styles.kpiRow}>
        <MetricTile label="Revenue yield" value={formatCurrency(totalRevenue)} icon="trending-up" tone="success" helper="Revenue attributed to campaigns" />
        <MetricTile label="Total spent" value={formatCurrency(totalSpent)} icon="card-outline" tone="warning" helper="Spend recorded to date" />
        <MetricTile label="Return on spend" value={formatPercent(overallRoi, 0)} icon="speedometer-outline" tone="info" helper="Profit per rupee spent" />
      </View>
      <View style={styles.quietGrid}>
        <MetricTile quiet label="Total budget" value={formatCurrency(totalBudget)} icon="wallet-outline" tone="primary" helper="Planned campaign spend" />
        <MetricTile quiet label="Net yield profit" value={formatCurrency(netProfit)} icon="cash-outline" tone={netProfit >= 0 ? 'success' : 'danger'} helper="Revenue less spend" />
        <MetricTile quiet label="Cost per lead" value={formatCurrency(averageCac)} icon="people-outline" tone="info" helper={totalLeads > 0 ? `${totalLeads} leads captured` : 'No leads captured yet'} />
      </View>

      <Panel title="Yield by channel" subtitle="Spend, revenue and return for every channel with recorded activity">
        <DetailRow header>
          <DetailHeaderCell style={styles.cellChannel} title="Channel" />
          <DetailHeaderCell style={styles.cellNum} align="right" title="Spent" />
          <DetailHeaderCell style={styles.cellNum} align="right" title="Revenue" />
          <DetailHeaderCell style={styles.cellNum} align="right" title="ROI" last />
        </DetailRow>
        {channels.map((channel, index) => (
          <DetailRow key={channel.platform} last={index === channels.length - 1}>
            <DetailCell style={styles.cellChannel}>
              <View style={styles.channelName}>
                <View style={[styles.channelDot, { backgroundColor: platformTone(channel.platform) }]} />
                <DetailText strong>{channel.label}</DetailText>
              </View>
            </DetailCell>
            <DetailCell style={styles.cellNum} align="right">
              <DetailText tone="muted">{formatCurrency(channel.spent)}</DetailText>
            </DetailCell>
            <DetailCell style={styles.cellNum} align="right">
              <DetailText tone="success">{formatCurrency(channel.revenue)}</DetailText>
            </DetailCell>
            <DetailCell style={styles.cellNum} align="right" last>
              <DetailText tone={channel.profit >= 0 ? 'success' : 'danger'}>{formatPercent(channel.roi, 0)}</DetailText>
            </DetailCell>
          </DetailRow>
        ))}
      </Panel>

      <Panel title="Campaign efficiency" subtitle="What each campaign spent against what it returned">
        <DetailRow header>
          <DetailHeaderCell style={styles.cellChannel} title="Campaign" />
          <DetailHeaderCell style={styles.cellNum} align="right" title="Spent" />
          <DetailHeaderCell style={styles.cellNum} align="right" title="Revenue" />
          <DetailHeaderCell style={styles.cellNum} align="right" title="ROI" last />
        </DetailRow>
        {campaigns.map((campaign, index) => {
          const profit = campaign.analytics.revenue - campaign.spent;
          const roi = campaign.spent > 0 ? (profit / campaign.spent) * 100 : 0;
          return (
            <DetailRow key={campaign._id} last={index === campaigns.length - 1}>
              <DetailCell style={styles.cellChannel}>
                <View style={styles.channelName}>
                  <View style={[styles.channelDot, { backgroundColor: platformTone(campaign.platform) }]} />
                  <DetailText>{campaign.name}</DetailText>
                </View>
              </DetailCell>
              <DetailCell style={styles.cellNum} align="right">
                <DetailText tone="muted">{formatCurrency(campaign.spent)}</DetailText>
              </DetailCell>
              <DetailCell style={styles.cellNum} align="right">
                <DetailText tone="success">{formatCurrency(campaign.analytics.revenue)}</DetailText>
              </DetailCell>
              <DetailCell style={styles.cellNum} align="right" last>
                <DetailText tone={profit >= 0 ? 'success' : 'danger'}>{formatPercent(roi, 0)}</DetailText>
              </DetailCell>
            </DetailRow>
          );
        })}
      </Panel>
    </View>
  );
}
