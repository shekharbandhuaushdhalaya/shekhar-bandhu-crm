import { formatMoneyAuto, formatMultiple, formatPercent } from '../../utils/format';
import { PLATFORM_ACCENT } from '../../constants/socialBrand';
import { View } from 'react-native';
import { Campaign, CampaignPerformance, CampaignTotals } from '../../utils/api';
import { useTheme, useStyles } from '../../utils/themeContext';
import { EmptyState, MetricTile, Panel } from '../../components/WorkspacePrimitives';
import { StatusNote } from '../../components/StatusNote';
import { DetailCell, DetailHeaderCell, DetailRow, DetailText } from '../../components/DetailTable';
import { createStyles } from './dashboardStyles';
import { PLATFORM_LABELS } from './dashboardConstants';
import { WorkspaceButton } from '../../components/WorkspaceButton';

type Props = {
  /** One page of campaigns; the totals below cover every campaign the firm has run. */
  campaigns: Campaign[];
  total: number;
  totals: CampaignTotals | null;
  performance: CampaignPerformance | null;
  canSeeAnalytics: boolean;
  error?: string | null;
  onRetry?: () => void;
};

export default function DashboardMarketingAnalyticsTab({ campaigns, total, totals, performance, canSeeAnalytics, error, onRetry }: Props) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  const formatCurrency = (v: number) => formatMoneyAuto((v || 0));

  const totalBudget = totals?.budget ?? 0;
  const totalSpent = totals?.spent ?? 0;
  const totalRevenue = performance?.totals.revenue ?? 0;
  const netProfit = totalRevenue - totalSpent;
  const returnOnSpend = performance?.totals.returnOnSpend ?? 0;
  const totalLeads = performance?.totals.leads ?? 0;
  const averageCac = totalLeads > 0 ? totalSpent / totalLeads : 0;
  const shownOf = total > campaigns.length ? `${campaigns.length} of ${total} campaigns` : undefined;

  const platformTone = (platform: string) => PLATFORM_ACCENT[platform] || colors.primary;

  const channels = (performance?.byPlatform ?? []).map(channel => {
    const profit = channel.revenue - channel.spent;
    return {
      ...channel,
      label: PLATFORM_LABELS[channel.platform] || channel.platform,
      profit,
      roi: channel.spent > 0 ? (profit / channel.spent) * 100 : 0,
    };
  });

  const retryPanel = error ? (
    <Panel title="Marketing analytics may be out of date" subtitle={error}>
      <WorkspaceButton label="Retry" onPress={onRetry} variant="secondary" />
    </Panel>
  ) : null;

  if (total === 0) {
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
        <MetricTile label="Total spent" value={formatCurrency(totalSpent)} icon="card-outline" tone="warning" helper="Spend recorded to date" />
        {canSeeAnalytics ? (
          <>
            <MetricTile label="Revenue yield" value={formatCurrency(totalRevenue)} icon="trending-up" tone="success" helper="Revenue attributed to campaigns" />
            <MetricTile label="Return on spend" value={formatMultiple(returnOnSpend, 1)} icon="speedometer-outline" tone="info" helper="Revenue per rupee spent" />
          </>
        ) : null}
      </View>
      <View style={styles.quietGrid}>
        <MetricTile quiet label="Total budget" value={formatCurrency(totalBudget)} icon="wallet-outline" tone="primary" helper="Planned campaign spend" />
        <MetricTile quiet label="Campaigns" value={String(totals?.campaigns ?? total)} icon="megaphone-outline" tone="info" helper={shownOf ?? 'Every campaign on record'} />
        {canSeeAnalytics ? (
          <>
            <MetricTile quiet label="Net yield profit" value={formatCurrency(netProfit)} icon="cash-outline" tone={netProfit >= 0 ? 'success' : 'danger'} helper="Revenue less spend" />
            <MetricTile quiet label="Cost per lead" value={formatCurrency(averageCac)} icon="people-outline" tone="info" helper={totalLeads > 0 ? `${totalLeads} leads captured` : 'No leads captured yet'} />
          </>
        ) : null}
      </View>

      {canSeeAnalytics ? (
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
      ) : (
        <StatusNote icon="lock-closed-outline" text="Campaign revenue, leads and return on spend need the campaign analytics permission." />
      )}

      <Panel title="Campaign efficiency" subtitle={shownOf ?? 'What each campaign spent against what it returned'}>
        <DetailRow header>
          <DetailHeaderCell style={styles.cellChannel} title="Campaign" />
          <DetailHeaderCell style={styles.cellNum} align="right" title="Spent" />
          {canSeeAnalytics ? <DetailHeaderCell style={styles.cellNum} align="right" title="Revenue" /> : null}
          {canSeeAnalytics ? <DetailHeaderCell style={styles.cellNum} align="right" title="ROI" last /> : <DetailHeaderCell style={styles.cellNum} align="right" title="Budget" last />}
        </DetailRow>
        {campaigns.map((campaign, index) => {
          const profit = (campaign.analytics?.revenue || 0) - campaign.spent;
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
              {canSeeAnalytics ? (
                <>
                  <DetailCell style={styles.cellNum} align="right">
                    <DetailText tone="success">{formatCurrency(campaign.analytics?.revenue || 0)}</DetailText>
                  </DetailCell>
                  <DetailCell style={styles.cellNum} align="right" last>
                    <DetailText tone={profit >= 0 ? 'success' : 'danger'}>{formatPercent(roi, 0)}</DetailText>
                  </DetailCell>
                </>
              ) : (
                <DetailCell style={styles.cellNum} align="right" last>
                  <DetailText tone="muted">{formatCurrency(campaign.budget)}</DetailText>
                </DetailCell>
              )}
            </DetailRow>
          );
        })}
      </Panel>
    </View>
  );
}
