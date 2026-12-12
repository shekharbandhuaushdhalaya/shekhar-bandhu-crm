import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { AppText as Text } from '../../components/AppText';
import React, { useState, useEffect, useRef } from 'react';
import { View, ScrollView, StyleSheet, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, LightColors, Typography, withAlpha } from '../../constants/theme';
import { api } from '../../utils/api';
import { useTheme, useStyles } from '../../utils/themeContext';
import { useToast } from '../../utils/ToastContext';
import { usePermission } from '../../utils/permissions';

export default function AiAnalyticsPage() {
  const { showToast } = useToast();
  const { colors } = useTheme();
  const permission = usePermission();
  const canViewForecastBacktest = permission.can('report:view');
  const styles = useStyles(createStyles);

  const [apiKey, setApiKey] = useState('');
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [savingKey, setSavingKey] = useState(false);
  
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [metricDictionary, setMetricDictionary] = useState<{ version: string; metrics: any[] } | null>(null);
  const [showMetricDictionary, setShowMetricDictionary] = useState(false);
  const [forecastBacktest, setForecastBacktest] = useState<any>(null);
  const [forecastBacktestLoading, setForecastBacktestLoading] = useState(false);
  const [forecastBacktestError, setForecastBacktestError] = useState('');
  const mountedRef = useRef(false);
  const requestIdRef = useRef(0);
  const [messages, setMessages] = useState<Array<{ sender: 'user' | 'ai'; text: string; data?: any }>>([
    {
      sender: 'ai',
      text: 'Namaste!  I am your Shekhar Bandhu Business AI Assistant. Ask me anything about your sales, GST liabilities, stock levels, or customer balances!'
    }
  ]);

  useEffect(() => {
    mountedRef.current = true;
    let active = true;
    const loadSettings = async () => {
      try {
        const config = await api.getSystemSettings();
        if (active && config?.geminiApiKey) setApiKey(config.geminiApiKey);
      } catch (err: any) {
        if (active) {
          console.error('Failed to load system settings:', err);
          showToast(`AI settings unavailable: ${err?.message || 'Could not load the saved AI configuration. Please retry.'}`, 'error');
        }
      }
    };
    loadSettings();
    const loadMetricDictionary = async () => {
      try {
        const result = await api.requestJson<{ version: string; metrics: any[] }>('/analytics/metric-definitions');
        if (active) setMetricDictionary(result);
      } catch (err) {
        // The assistant remains usable if metric metadata is temporarily unavailable.
        if (active) setMetricDictionary(null);
      }
    };
    loadMetricDictionary();
    return () => {
      active = false;
      mountedRef.current = false;
      requestIdRef.current += 1;
    };
  }, [showToast]);

  useEffect(() => {
    if (!canViewForecastBacktest) return;
    let active = true;
    setForecastBacktestLoading(true);
    api.requestJson<any>('/analytics/demand-forecasting/backtest')
      .then(result => { if (active) { setForecastBacktest(result); setForecastBacktestError(''); } })
      .catch((err: any) => { if (active) setForecastBacktestError(err?.message || 'Forecast backtest is unavailable.'); })
      .finally(() => { if (active) setForecastBacktestLoading(false); });
    return () => { active = false; };
  }, [canViewForecastBacktest]);

  const handleSaveKey = async () => {
    if (savingKey) return;
    try {
      setSavingKey(true);
      await api.updateSystemSettings({ geminiApiKey: apiKey.trim() });
      if (!mountedRef.current) return;
      setShowKeyInput(false);
      showToast('AI settings saved successfully.', 'success');
    } catch (err: any) {
      if (mountedRef.current) showToast(err?.message || 'Unable to save the AI API key. Please retry.', 'error');
    } finally {
      if (mountedRef.current) setSavingKey(false);
    }
  };

  const handleAsk = async (customText?: string) => {
    if (loading) return;
    const requestId = ++requestIdRef.current;
    const textToAsk = customText || prompt;
    if (!textToAsk.trim()) return;

    const userMsg = textToAsk.trim();
    setMessages(prev => [...prev, { sender: 'user', text: userMsg }]);
    if (!customText) setPrompt('');

    try {
      setLoading(true);
      const res = await api.askAiAnalytics(userMsg);
      if (mountedRef.current && requestId === requestIdRef.current) setMessages(prev => [
        ...prev,
        {
          sender: 'ai',
          text: res.answer || res.message || 'No response generated.',
          data: res.data
        }
      ]);
    } catch (err: any) {
      if (mountedRef.current && requestId === requestIdRef.current) setMessages(prev => [
        ...prev,
        {
          sender: 'ai',
          text: `Unable to query AI Analytics: ${err?.message || 'Check your connection and retry.'}`
        }
      ]);
    } finally {
      if (mountedRef.current && requestId === requestIdRef.current) setLoading(false);
    }
  };

  const SUGGESTED_PROMPTS = [
    ' What is our total sales revenue this month?',
    ' Who are our top customers by outstanding balance?',
    ' Which products are low in warehouse stock?',
    ' What is our GST tax liability estimation for this quarter?',
    ' Show yield efficiency of recent production runs'
  ];

  return (
    <View style={styles.container}>
      {/* Governed definitions keep business terms and assumptions visible beside AI answers. */}
      <View style={styles.paddingHorizontalLgPaddingTopMd}>
        <TouchableOpacity
          style={styles.metricDictionaryToggle}
          onPress={() => setShowMetricDictionary(value => !value)}
          accessibilityRole="button"
          accessibilityState={{ expanded: showMetricDictionary }}
        >
          <Ionicons name="book-outline" size={16} color={colors.primary} />
          <Text style={styles.metricDictionaryToggleText}>
            {showMetricDictionary ? 'Hide metric definitions' : 'View metric definitions'}
          </Text>
          <Ionicons name={showMetricDictionary ? 'chevron-up' : 'chevron-down'} size={16} color={colors.text.muted} />
        </TouchableOpacity>
        {showMetricDictionary && metricDictionary ? (
          <View style={styles.metricDictionaryCard}>
            <Text style={styles.metricDictionaryVersion}>Definitions v{metricDictionary.version}</Text>
            {metricDictionary.metrics.map(metric => (
              <View key={metric.id} style={styles.metricDefinition}>
                <Text style={styles.metricDefinitionTitle}>{metric.label}</Text>
                <Text style={styles.metricDefinitionText}>{metric.calculation}</Text>
                <Text style={styles.metricDefinitionText}>Unit: {metric.unit}</Text>
                {(metric.limitations || []).map((limitation: string, index: number) => (
                  <Text key={index} style={styles.metricDefinitionNote}>• {limitation}</Text>
                ))}
              </View>
            ))}
          </View>
        ) : null}
      </View>

      {canViewForecastBacktest ? (
        <View style={styles.summaryCard}>
          <Text style={styles.bodySmPrimaryStrong}>Demand forecast backtest</Text>
          <Text style={styles.captionColorMutedMarginTop3}>Three rolling, held-out completed months; historical forecasts are compared with actual sales in boxes.</Text>
          {forecastBacktestLoading ? (
            <ActivityIndicator style={styles.marginTopSmAlignSelfFlexstart} color={colors.primary} />
          ) : forecastBacktestError ? (
            <Text style={styles.captionColorWarningMarginTopSm}>{forecastBacktestError}</Text>
          ) : forecastBacktest?.metrics ? (
            <View style={styles.rowFlexWrapWrapGapMdMarginTopSm}>
              <View><Text style={styles.eyebrowMuted}>MAE</Text><Text style={styles.bodySmPrimaryStrong}>{forecastBacktest.metrics.maeBoxes ?? '—'} boxes</Text></View>
              <View><Text style={styles.eyebrowMuted}>WAPE</Text><Text style={styles.bodySmPrimaryStrong}>{forecastBacktest.metrics.wapePercent == null ? '—' : `${forecastBacktest.metrics.wapePercent}%`}</Text></View>
              <View><Text style={styles.eyebrowMuted}>MAPE</Text><Text style={styles.bodySmPrimaryStrong}>{forecastBacktest.metrics.mapePercent == null ? '—' : `${forecastBacktest.metrics.mapePercent}%`}</Text></View>
              <View><Text style={styles.eyebrowMuted}>Samples</Text><Text style={styles.bodySmPrimaryStrong}>{forecastBacktest.metrics.evaluatedProductMonths}</Text></View>
            </View>
          ) : (
            <Text style={styles.captionColorMutedMarginTopSm}>No eligible historical product-months are available yet.</Text>
          )}
          {forecastBacktest?.evaluationMonths?.length ? <Text style={styles.captionMutedTopXs}>Evaluation months: {forecastBacktest.evaluationMonths.join(', ')}. Zero-actual months are excluded from MAPE.</Text> : null}
        </View>
      ) : null}

      {/* Suggested Quick Prompt Chips */}
      <View style={styles.paddingHorizontalLgPaddingTopMdMarginBottomXs}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.noShrink} contentContainerStyle={{ gap: Spacing.sm }}>
          {SUGGESTED_PROMPTS.map((sp, idx) => (
            <TouchableOpacity key={idx} style={styles.promptChip} onPress={() => handleAsk(sp)} disabled={loading}>
              <Text style={styles.promptChipText}>{sp}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Conversational Message Feed */}
      <ScrollView style={styles.flexFill} contentContainerStyle={{ padding: Spacing.xxl, gap: Spacing.lg }}>
        {messages.map((msg, idx) => (
          <View
            key={idx}
            style={[
              styles.msgBubble,
              msg.sender === 'user' ? styles.userBubble : styles.aiBubble
            ]}
          >
            <View style={styles.rowCenterGapTightMarginBottomXs}>
              <Ionicons
                name={msg.sender === 'user' ? 'person-circle-outline' : 'sparkles'}
                size={16}
                color={msg.sender === 'user' ? colors.onPrimary : colors.primary}
              />
              <Text style={[styles.msgSender, { color: msg.sender === 'user' ? colors.onPrimary : colors.primary }]}>
                {msg.sender === 'user' ? 'You' : 'Shekhar Bandhu Business AI'}
              </Text>
            </View>

            <Text style={[styles.msgText, { color: msg.sender === 'user' ? colors.onPrimary : colors.text.primary }]}>
              {msg.text}
            </Text>

            {msg.data && Array.isArray(msg.data) && msg.data.length > 0 && (
              <View style={styles.dataContainer}>
                <Text style={styles.dataTitle}> Live CRM Data Context:</Text>
                {msg.data.map((d, dIdx) => (
                  <View key={dIdx} style={styles.dataRow}>
                    <Text style={styles.dataRowText}>• {JSON.stringify(d).replace(/[{}"']/g, ' ')}</Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        ))}

        {loading && (
          <View style={[styles.msgBubble, styles.aiBubble, { flexDirection: 'row', alignItems: 'center', gap: Spacing.md }]}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.bodySmColorMutedFontStyleItalic}>
              बिक्री, जीएसटी एवं डेटाबेस का विश्लेषण किया जा रहा है...
            </Text>
          </View>
        )}
      </ScrollView>

      {/* Bottom Fixed Questioning Bar */}
      <View style={styles.bottomBar}>
        <TextInput
          style={styles.bottomInput}
          placeholder="Ask a question about your business..."
          placeholderTextColor={colors.text.muted}
          value={prompt}
          onChangeText={setPrompt}
          editable={!loading}
          onSubmitEditing={() => handleAsk()}
        />
        <TouchableOpacity
          style={[styles.sendBtn, { opacity: (loading || !prompt.trim()) ? 0.6 : 1 }]}
          onPress={() => handleAsk()}
          disabled={loading || !prompt.trim()}
        >
          {loading ? (
            <ActivityIndicator size="small" color={colors.onPrimary} />
          ) : (
            <Ionicons name="send" size={18} color={colors.onPrimary} />
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg.primary },
  header: {
    paddingHorizontal: Spacing.xxl,
    paddingVertical: Spacing.md,
    backgroundColor: colors.bg.card,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  aiIconBadge: { width: 40, height: 40, borderRadius: Radius.xl, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { ...Typography.h3, fontWeight: '600', color: colors.text.primary },
  headerSubtitle: { ...Typography.caption, color: colors.text.muted, marginTop: 1 },
  keyConfigBtn: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: Spacing.sm, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.sm, backgroundColor: withAlpha(colors.primary, 0.071), borderWidth: 1, borderColor: withAlpha(colors.primary, 0.188) },
  keyConfigBtnText: { ...Typography.bodySm, fontWeight: '600', color: colors.primary },

  keyCard: { margin: Spacing.xxl, padding: Spacing.lg, backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border },
  keyCardTitle: { ...Typography.body, fontWeight: '600', color: colors.text.primary },
  keyCardSubtitle: { ...Typography.bodySm, color: colors.text.muted, marginTop: Spacing.xs },
  keyInput: { ...Typography.bodySm, flex: 1, minHeight: 44, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, paddingHorizontal: Spacing.md, backgroundColor: colors.bg.primary, color: colors.text.primary },
  keySaveBtn: { paddingHorizontal: Spacing.lg, minHeight: 44, backgroundColor: colors.primary, borderRadius: Radius.md, justifyContent: 'center', alignItems: 'center' },
  keySaveBtnText: { ...Typography.bodySm, color: colors.onPrimary, fontWeight: '600' },

  metricDictionaryToggle: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: Spacing.sm, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },
  metricDictionaryToggleText: { ...Typography.caption, color: colors.primary, fontWeight: '600' },
  metricDictionaryCard: { marginTop: Spacing.sm, padding: Spacing.lg, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card, gap: Spacing.md },
  metricDictionaryVersion: { ...Typography.caption, color: colors.text.muted, fontWeight: '600' },
  metricDefinition: { paddingTop: Spacing.sm, borderTopWidth: 1, borderTopColor: colors.border, gap: Spacing.xs },
  metricDefinitionTitle: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' },
  metricDefinitionText: { ...Typography.caption, color: colors.text.secondary },
  metricDefinitionNote: { ...Typography.caption, color: colors.text.muted },
  promptChip: { paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.xl, backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.border },
  promptChipText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },

  msgBubble: { maxWidth: '85%', padding: Spacing.lg, borderRadius: Radius.lg },
  userBubble: { alignSelf: 'flex-end', backgroundColor: colors.primary, borderBottomRightRadius: 2 },
  aiBubble: { alignSelf: 'flex-start', backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.border, borderBottomLeftRadius: 2 },
  msgSender: { ...Typography.caption },
  msgText: { ...Typography.bodySm },
  
  dataContainer: { marginTop: Spacing.md, paddingTop: Spacing.sm, borderTopWidth: 1, borderTopColor: withAlpha(colors.border, 0.376) },
  dataTitle: { ...Typography.caption, color: colors.primary, marginBottom: Spacing.xs },
  dataRow: { paddingVertical: Spacing.xs },
  dataRowText: { ...Typography.caption, color: colors.text.muted },

  bottomBar: { padding: Spacing.lg, backgroundColor: colors.bg.card, borderTopWidth: 1, borderTopColor: colors.border, flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  bottomInput: { ...Typography.body, flex: 1, height: 44, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, paddingHorizontal: Spacing.lg, backgroundColor: colors.bg.primary, color: colors.text.primary },
  sendBtn: { width: 44, height: 44, borderRadius: Radius.md, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  paddingHorizontalLgPaddingTopMd: { paddingHorizontal: Spacing.xxl, paddingTop: Spacing.lg },
  summaryCard: { marginHorizontal: Spacing.xxl, marginTop: Spacing.lg, padding: Spacing.lg, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, backgroundColor: colors.bg.card },
  bodySmPrimaryStrong: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' },
  captionColorMutedMarginTop3: { ...Typography.caption, color: colors.text.muted, marginTop: 3 },
  marginTopSmAlignSelfFlexstart: { marginTop: Spacing.sm, alignSelf: 'flex-start' },
  captionColorWarningMarginTopSm: { ...Typography.caption, color: colors.warning, marginTop: Spacing.sm },
  rowFlexWrapWrapGapMdMarginTopSm: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.lg, marginTop: Spacing.sm },
  eyebrowMuted: { ...Typography.eyebrow, color: colors.text.muted },
  captionColorMutedMarginTopSm: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.sm },
  captionMutedTopXs: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs },
  paddingHorizontalLgPaddingTopMdMarginBottomXs: { paddingHorizontal: Spacing.xxl, paddingTop: Spacing.lg, marginBottom: Spacing.xs },
  noShrink: { flexGrow: 0, flexShrink: 0 },
  flexFill: { flex: 1 },
  rowCenterGapTightMarginBottomXs: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.xs },
  bodySmColorMutedFontStyleItalic: { ...Typography.bodySm, color: colors.text.muted, fontStyle: 'italic' }
});
