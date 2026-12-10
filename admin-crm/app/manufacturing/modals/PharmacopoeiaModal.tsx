import { WorkspaceLoading } from './../../../components/WorkspacePrimitives';
import { PressableOpacity as TouchableOpacity } from './../../../components/PressableOpacity';
import { AppTextInput as TextInput } from './../../../components/AppTextInput';
import { AppText as Text } from './../../../components/AppText';
import { Typography, Radius, Spacing } from '../../../constants/theme';
import React, { useState, useEffect } from 'react';
import { View, Modal, ScrollView, Pressable, ActivityIndicator, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { createStyles } from '../manufacturingStyles';
import { api } from '../../../utils/api';
import { useDebouncedValue } from '../../../utils/useDebouncedValue';

interface Props {
  visible: boolean;
  onClose: () => void;
  onRefreshMaterials: () => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export default function PharmacopoeiaModal({ visible, onClose, onRefreshMaterials, showToast }: Props) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  const [viewTab, setViewTab] = useState<'all' | 'unverified'>('all');
  const [unverifiedCount, setUnverifiedCount] = useState<number>(0);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [editingRefId, setEditingRefId] = useState<string | null>(null);
  const [refText, setRefText] = useState<string>('');

  const [search, setSearch] = useState<string>('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [selectedStandard, setSelectedStandard] = useState<string>('all');
  const [monographs, setMonographs] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [page, setPage] = useState<number>(1);
  const [hasMore, setHasMore] = useState<boolean>(false);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [importingId, setImportingId] = useState<string | null>(null);
  const [importingAll, setImportingAll] = useState<boolean>(false);

  const fetchUnverifiedCount = async () => {
    try {
      const list = await api.getUnverifiedPharmacopoeia();
      if (Array.isArray(list)) {
        setUnverifiedCount(list.length);
        if (viewTab === 'unverified') {
          setMonographs(list);
        }
      }
    } catch (error: any) {
      showToast(error?.message || 'Unable to load the unverified monograph count.', 'error');
    }
  };

  useEffect(() => {
    if (!visible) return;

    let active = true;
    fetchUnverifiedCount();

    const fetchMonographs = async () => {
      try {
        if (monographs.length === 0) {
          setLoading(true);
        } else {
          setIsSearching(true);
        }

        if (viewTab === 'unverified') {
          const list = await api.getUnverifiedPharmacopoeia();
          if (active) {
            let filtered = Array.isArray(list) ? list : [];
            if (debouncedSearch) {
              const q = debouncedSearch.toLowerCase();
              filtered = filtered.filter(m =>
                (m.ayurvedicName || '').toLowerCase().includes(q) ||
                (m.botanicalName || '').toLowerCase().includes(q) ||
                (m.monographRef || '').toLowerCase().includes(q)
              );
            }
            setMonographs(filtered);
            setHasMore(false);
          }
        } else {
          const data = await api.getPharmacopoeia(debouncedSearch, selectedStandard, { page: 1, limit: 50 });
          if (active) {
            const list = Array.isArray(data) ? data : [];
            setMonographs(list);
            setPage(1);
            setHasMore(list.length === 50);
          }
        }
      } catch (err: any) {
        if (active) {
          showToast(err.message || 'Failed to load Ayurvedic pharmacopoeia monographs', 'error');
        }
      } finally {
        if (active) {
          setLoading(false);
          setIsSearching(false);
        }
      }
    };

    fetchMonographs();

    return () => {
      active = false;
    };
  }, [visible, debouncedSearch, selectedStandard, viewTab]);

  const handleLoadMore = async () => {
    if (loadingMore || !hasMore || viewTab === 'unverified') return;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const data = await api.getPharmacopoeia(debouncedSearch, selectedStandard, { page: nextPage, limit: 50 });
      const list = Array.isArray(data) ? data : [];
      setMonographs(prev => [...prev, ...list]);
      setPage(nextPage);
      setHasMore(list.length === 50);
    } catch (err: any) {
      showToast(err.message || 'Failed to load more monographs', 'error');
    } finally {
      setLoadingMore(false);
    }
  };

  const handleImportSingle = async (monograph: any) => {
    try {
      setImportingId(monograph._id);
      const res = await api.importPharmacopoeiaToRawMaterials({ monographId: monograph._id });
      showToast(res.message || `Imported ${monograph.ayurvedicName} into Raw Materials`, 'success');
      onRefreshMaterials();
    } catch (err: any) {
      showToast(err.message || `Failed to import ${monograph.ayurvedicName}`, 'error');
    } finally {
      setImportingId(null);
    }
  };

  const handleImportAll = async () => {
    try {
      setImportingAll(true);
      const res = await api.importPharmacopoeiaToRawMaterials({ importAll: true });
      showToast(res.message || 'Imported all Ayurvedic ingredients!', 'success');
      onRefreshMaterials();
    } catch (err: any) {
      showToast(err.message || 'Failed to import all ingredients', 'error');
    } finally {
      setImportingAll(false);
    }
  };

  const handleVerify = async (monograph: any) => {
    try {
      setVerifyingId(monograph._id);
      const updatedRef = editingRefId === monograph._id ? refText : monograph.monographRef;
      await api.verifyPharmacopoeia(monograph._id, { monographRef: updatedRef });
      showToast(`Verified & approved ${monograph.ayurvedicName}`, 'success');
      setEditingRefId(null);
      setMonographs(prev => prev.map(m => m._id === monograph._id ? { ...m, verified: true, monographRef: updatedRef } : m));
      setUnverifiedCount(prev => Math.max(0, prev - 1));
      if (viewTab === 'unverified') {
        setMonographs(prev => prev.filter(m => m._id !== monograph._id));
      }
    } catch (err: any) {
      showToast(err.message || `Failed to verify ${monograph.ayurvedicName}`, 'error');
    } finally {
      setVerifyingId(null);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <Pressable style={styles.modalBackdrop} onPress={onClose} />
        <View style={[styles.modalContainer, { maxWidth: 880, width: '94%', height: '90%' }]}>
          {/* Header */}
          <View style={styles.modalHeader}>
            <View>
              <Text style={styles.modalTitle}> Ayurvedic Pharmacopoeia Library (API / AFI)</Text>
              <Text style={{ ...Typography.caption, color: colors.text.secondary, marginTop: 2 }}>
                Official Ayurvedic Ingredients Master Monograph Database & Verification Review
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="Close dialog" style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="close" size={22} color={colors.text.primary} />
            </TouchableOpacity>
          </View>

          {/* Verification Tab Selector */}
          <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, paddingHorizontal: Spacing.md, backgroundColor: colors.bg.secondary }}>
            <TouchableOpacity
              onPress={() => setViewTab('all')}
              style={{
                minHeight: 44, justifyContent: 'center', paddingVertical: 10, paddingHorizontal: 14, borderBottomWidth: 2,
                borderBottomColor: viewTab === 'all' ? colors.primary : 'transparent'
              }}
            >
              <Text style={{ ...Typography.bodySm, fontWeight: '600', color: viewTab === 'all' ? colors.primary : colors.text.secondary }}>
                 All Monograph Database
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setViewTab('unverified')}
              style={{
                minHeight: 44, justifyContent: 'center', paddingVertical: 10, paddingHorizontal: 14, borderBottomWidth: 2,
                borderBottomColor: viewTab === 'unverified' ? colors.warning : 'transparent',
                flexDirection: 'row', alignItems: 'center', gap: 6
              }}
            >
              <Text style={{ ...Typography.bodySm, fontWeight: '600', color: viewTab === 'unverified' ? colors.warning : colors.text.secondary }}>
                 Pending Review
              </Text>
              <View style={{ backgroundColor: colors.warning + '20', paddingHorizontal: 6, paddingVertical: 1, borderRadius: Radius.md }}>
                <Text style={{ ...Typography.caption, fontWeight: '600', color: colors.warning }}>
                  {unverifiedCount}
                </Text>
              </View>
            </TouchableOpacity>
          </View>

          {/* Quick Bulk Seed Action Bar */}
          {viewTab === 'all' && (
            <View style={{
              backgroundColor: colors.primary + '12', padding: 12, borderRadius: Radius.sm,
              borderWidth: 1, borderColor: colors.primary + '30', marginHorizontal: Spacing.md, marginTop: 12,
              flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10
            }}>
              <View style={{ flex: 1, minWidth: 240 }}>
                <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.primary }}>
                   Bulk Import Ayurvedic Ingredients
                </Text>
                <Text style={{ ...Typography.eyebrow, color: colors.text.secondary, marginTop: 2 }}>
                  Instantly populate your Raw Materials Master with all standard Ayurvedic herbs, oils & Rasa Shastra minerals.
                </Text>
              </View>
              <TouchableOpacity
                style={{
                  backgroundColor: colors.primary, minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: Spacing.sm,
                  borderRadius: Radius.sm, flexDirection: 'row', alignItems: 'center', gap: 6, opacity: importingAll ? 0.6 : 1
                }}
                disabled={importingAll}
                onPress={handleImportAll}
              >
                {importingAll ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Ionicons name="cloud-download-outline" size={16} color="#fff" />
                )}
                <Text style={{ ...Typography.bodySm, color: '#fff', fontWeight: '600' }}>
                  {importingAll ? 'Importing All...' : 'Import All Monograph Ingredients'}
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Search & Filter Toolbar */}
          <View style={{ paddingHorizontal: Spacing.md, paddingTop: 12, paddingBottom: 6, flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
            <View style={{ flex: 2, minWidth: 200, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, paddingHorizontal: 10, paddingVertical: 6, minHeight: 44 }}>
              <Ionicons name="search-outline" size={16} color={colors.text.muted} style={{ marginRight: 6 }} />
              <TextInput
                style={{ ...Typography.bodySm, flex: 1, color: colors.text.primary, padding: 0 }}
                placeholder="Search Ayurvedic name, botanical binomial, or monograph ref..."
                placeholderTextColor={colors.text.muted}
                value={search}
                onChangeText={setSearch}
              />
              {isSearching && (
                <ActivityIndicator size="small" color={colors.primary} style={{ marginRight: 6 }} />
              )}
              {search.length > 0 && (
                <TouchableOpacity onPress={() => setSearch('')} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="close-circle" size={15} color={colors.text.muted} />
                </TouchableOpacity>
              )}
            </View>

            {viewTab === 'all' && (
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {['all', 'API', 'AFI'].map(std => {
                  const active = selectedStandard === std;
                  return (
                    <TouchableOpacity
                      key={std}
                      onPress={() => setSelectedStandard(std)}
                      style={{
                        minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 6, borderRadius: Radius.md, borderWidth: 1,
                        backgroundColor: active ? colors.primary : colors.bg.secondary,
                        borderColor: active ? colors.primary : colors.border
                      }}
                    >
                      <Text style={{ ...Typography.caption, fontWeight: '600', color: active ? '#fff' : colors.text.secondary }}>
                        {std === 'all' ? 'All Standards' : std}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
          </View>

          {/* List Content */}
          {loading ? (
            <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
              <WorkspaceLoading />
              <Text style={{ ...Typography.bodySm, color: colors.text.secondary, marginTop: Spacing.sm }}>Loading Ayurvedic Pharmacopoeia database...</Text>
            </View>
          ) : (
            <ScrollView style={{ flex: 1, padding: Spacing.md }} contentContainerStyle={{ gap: 12 }}>
              {monographs.length === 0 ? (
                <View style={{ padding: Spacing.xl, alignItems: 'center' }}>
                  <Text style={{ ...Typography.bodySm, color: colors.text.muted }}>
                    {viewTab === 'unverified' ? 'All pharmacopoeia entries have been verified!' : 'No pharmacopoeia monographs match your search.'}
                  </Text>
                </View>
              ) : (
                monographs.map(m => (
                  <View key={m._id} style={{
                    backgroundColor: colors.bg.card, borderRadius: Radius.sm, borderWidth: 1,
                    borderColor: m.verified === false ? colors.warning + '60' : colors.border, padding: 14, gap: Spacing.sm
                  }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: Spacing.sm }}>
                      <View style={{ flex: 1, minWidth: 240 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flexWrap: 'wrap' }}>
                          <Text style={{ ...Typography.h3, fontWeight: '600', color: colors.primary }}>
                             {m.ayurvedicName}
                          </Text>
                          <View style={{ backgroundColor: colors.primary + '15', paddingHorizontal: 6, paddingVertical: 2, borderRadius: Radius.xs, borderWidth: 0.5, borderColor: colors.primary + '40' }}>
                            <Text style={{ ...Typography.eyebrow, fontWeight: '600', color: colors.primary }}>
                              {m.pharmacopoeialStandard || 'API'} Monograph
                            </Text>
                          </View>
                          {m.verified === false ? (
                            <View style={{ backgroundColor: colors.warning + '18', paddingHorizontal: 6, paddingVertical: 2, borderRadius: Radius.xs, borderWidth: 0.5, borderColor: colors.warning + '50' }}>
                              <Text style={{ ...Typography.eyebrow, fontWeight: '600', color: colors.warning }}>
                                 Pending Review (AI-generated)
                              </Text>
                            </View>
                          ) : (
                            <View style={{ backgroundColor: colors.success + '15', paddingHorizontal: 6, paddingVertical: 2, borderRadius: Radius.xs, borderWidth: 0.5, borderColor: colors.success + '40' }}>
                              <Text style={{ ...Typography.eyebrow, fontWeight: '600', color: colors.success }}>
                                 Verified Official
                              </Text>
                            </View>
                          )}
                          {m.isScheduleE1 && (
                            <View style={{ backgroundColor: colors.danger + '15', paddingHorizontal: 6, paddingVertical: 2, borderRadius: Radius.xs, borderWidth: 0.5, borderColor: colors.danger + '40' }}>
                              <Text style={{ ...Typography.eyebrow, fontWeight: '600', color: colors.danger }}>
                                 Schedule E1 Toxic Herb
                              </Text>
                            </View>
                          )}
                        </View>
                        <Text style={{ ...Typography.bodySm, fontStyle: 'italic', fontWeight: '600', color: colors.text.secondary, marginTop: 3 }}>
                          {m.botanicalName} {m.family ? `(${m.family})` : ''}
                        </Text>
                      </View>

                      {/* Actions */}
                      <View style={{ flexDirection: 'row', gap: Spacing.sm, flexWrap: 'wrap' }}>
                        {m.verified === false && (
                          <TouchableOpacity
                            style={{
                              backgroundColor: colors.primary, minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 6,
                              borderRadius: Radius.sm, flexDirection: 'row', alignItems: 'center', gap: 6,
                              opacity: verifyingId === m._id ? 0.6 : 1
                            }}
                            disabled={verifyingId === m._id}
                            onPress={() => handleVerify(m)}
                          >
                            {verifyingId === m._id ? (
                              <ActivityIndicator size="small" color="#fff" />
                            ) : (
                              <Ionicons name="checkmark-circle-outline" size={16} color="#fff" />
                            )}
                            <Text style={{ ...Typography.caption, fontWeight: '600', color: '#fff' }}>
                              Approve & Verify
                            </Text>
                          </TouchableOpacity>
                        )}

                        <TouchableOpacity
                          style={{
                            backgroundColor: colors.success + '15', borderColor: colors.success, borderWidth: 1,
                            minHeight: 44, paddingHorizontal: 12, paddingVertical: 6, borderRadius: Radius.md, flexDirection: 'row',
                            alignItems: 'center', gap: 6, opacity: importingId === m._id ? 0.6 : 1
                          }}
                          disabled={importingId === m._id}
                          onPress={() => handleImportSingle(m)}
                        >
                          {importingId === m._id ? (
                            <ActivityIndicator size="small" color={colors.success} />
                          ) : (
                            <Ionicons name="add-circle-outline" size={16} color={colors.success} />
                          )}
                          <Text style={{ ...Typography.caption, fontWeight: '600', color: colors.success }}>
                            Import to Raw Materials
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>

                    {/* Metadata Specs & Monograph Citation Edit */}
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, backgroundColor: colors.bg.secondary, padding: Spacing.sm, borderRadius: Radius.sm, alignItems: 'center' }}>
                      <Text style={{ ...Typography.caption, color: colors.text.secondary }}>
                        Part Used: <Text style={{ fontWeight: '600', color: colors.text.primary }}>{m.partUsed || 'Whole'}</Text>
                      </Text>
                      {editingRefId === m._id ? (
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, minWidth: 220 }}>
                          <Text style={{ ...Typography.caption, color: colors.text.secondary }}>Ref:</Text>
                          <TextInput
                            style={{ ...Typography.caption, flex: 1, color: colors.text.primary, backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.xs, paddingHorizontal: 6, paddingVertical: 2 }}
                            value={refText}
                            onChangeText={setRefText}
                          />
                          <TouchableOpacity onPress={() => handleVerify(m)} style={{ minHeight: 44, justifyContent: 'center', backgroundColor: colors.success, paddingHorizontal: 10, paddingVertical: 6, borderRadius: Radius.md }}>
                            <Text style={{ ...Typography.eyebrow, fontWeight: '600', color: '#fff' }}>Save</Text>
                          </TouchableOpacity>
                        </View>
                      ) : (
                        <TouchableOpacity onPress={() => { setEditingRefId(m._id); setRefText(m.monographRef || ''); }} style={{ minHeight: 44, justifyContent: 'center' }}>
                          <Text style={{ ...Typography.caption, color: colors.text.secondary }}>
                            Ref: <Text style={{ fontWeight: '600', color: colors.text.primary }}>{m.monographRef || '(Click to edit ref)'}</Text>
                            <Ionicons name="pencil-outline" size={11} color={colors.primary} style={{ marginLeft: Spacing.xs }} />
                          </Text>
                        </TouchableOpacity>
                      )}
                      {m.dosage && (
                        <Text style={{ ...Typography.caption, color: colors.text.secondary }}>
                          Dosage: <Text style={{ fontWeight: '600', color: colors.text.primary }}>{m.dosage}</Text>
                        </Text>
                      )}
                    </View>

                    {/* Ayurvedic Dravyaguna Attributes */}
                    {(m.rasa?.length > 0 || m.virya || m.vipaka) && (
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: 2 }}>
                        {m.rasa?.length > 0 && (
                          <View style={{ backgroundColor: colors.bg.secondary, paddingHorizontal: 6, paddingVertical: 2, borderRadius: Radius.xs }}>
                            <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>Rasa: <Text style={{ fontWeight: '600', color: colors.text.primary }}>{m.rasa.join(', ')}</Text></Text>
                          </View>
                        )}
                        {m.virya && (
                          <View style={{ backgroundColor: colors.bg.secondary, paddingHorizontal: 6, paddingVertical: 2, borderRadius: Radius.xs }}>
                            <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>Virya: <Text style={{ fontWeight: '600', color: colors.text.primary }}>{m.virya}</Text></Text>
                          </View>
                        )}
                        {m.vipaka && (
                          <View style={{ backgroundColor: colors.bg.secondary, paddingHorizontal: 6, paddingVertical: 2, borderRadius: Radius.xs }}>
                            <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>Vipaka: <Text style={{ fontWeight: '600', color: colors.text.primary }}>{m.vipaka}</Text></Text>
                          </View>
                        )}
                      </View>
                    )}

                    {m.therapeuticUses?.length > 0 && (
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs, alignItems: 'center' }}>
                        <Text style={{ ...Typography.eyebrow, fontWeight: '600', color: colors.primary }}>Therapeutic Uses:</Text>
                        {m.therapeuticUses.map((use: string, uIdx: number) => (
                          <View key={uIdx} style={{ backgroundColor: colors.primary + '10', paddingHorizontal: 6, paddingVertical: 2, borderRadius: Radius.xs }}>
                            <Text style={{ ...Typography.eyebrow, fontWeight: '600', color: colors.primary }}>{use}</Text>
                          </View>
                        ))}
                      </View>
                    )}

                    {m.description && (
                      <Text style={{ ...Typography.caption, color: colors.text.secondary }}>
                        {m.description}
                      </Text>
                    )}
                  </View>
                ))
              )}
              {hasMore && viewTab === 'all' && (
                <TouchableOpacity
                  style={{
                    padding: 12, borderRadius: Radius.sm, backgroundColor: colors.bg.secondary,
                    borderWidth: 1, borderColor: colors.border, alignItems: 'center', marginVertical: Spacing.sm
                  }}
                  disabled={loadingMore}
                  onPress={handleLoadMore}
                >
                  {loadingMore ? (
                    <ActivityIndicator size="small" color={colors.primary} />
                  ) : (
                    <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.primary }}>
                      Load More Monographs (Page {page + 1})
                    </Text>
                  )}
                </TouchableOpacity>
              )}
            </ScrollView>
          )}

          {/* Footer */}
          <View style={styles.modalFooter}>
            <TouchableOpacity style={styles.cancelBtn} onPress={onClose}>
              <Text style={styles.cancelBtnText}>Close Library</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}
