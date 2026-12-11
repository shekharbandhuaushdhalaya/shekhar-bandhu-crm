import { AppModal } from './../../../components/AppModal';
import { WorkspaceLoading, WorkspaceTabs, FilterChip, EmptyState } from './../../../components/WorkspacePrimitives';
import { PressableOpacity as TouchableOpacity } from './../../../components/PressableOpacity';
import { AppTextInput as TextInput } from './../../../components/AppTextInput';
import { AppText as Text } from './../../../components/AppText';
import React, { useState, useEffect } from 'react';
import { View, ActivityIndicator } from 'react-native';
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
    <AppModal
      visible={visible}
      onClose={onClose}
      title="Ayurvedic Pharmacopoeia Library (API / AFI)"
      subtitle="Official Ayurvedic Ingredients Master Monograph Database & Verification Review"
      size="lg"
      bodyStyle={styles.phBody}
      footer={[{ label: 'Close Library', onPress: onClose }]}
      toolbar={(
        <>
          <WorkspaceTabs
            tabs={[
              { id: 'all', label: 'All Monograph Database' },
              { id: 'unverified', label: 'Pending Review', badge: unverifiedCount },
            ]}
            value={viewTab}
            onChange={setViewTab}
            accessibilityLabel="Pharmacopoeia views"
          />

          {viewTab === 'all' && (
            <View style={styles.phBanner}>
              <View style={styles.phBannerBody}>
                <Text style={styles.phBannerTitle}>Bulk Import Ayurvedic Ingredients</Text>
                <Text style={styles.phBannerText}>
                  Instantly populate your Raw Materials Master with all standard Ayurvedic herbs, oils & Rasa Shastra minerals.
                </Text>
              </View>
              <TouchableOpacity
                style={[styles.phActionBtn, styles.phActionPrimary, importingAll && styles.phActionBusy]}
                disabled={importingAll}
                onPress={handleImportAll}
                accessibilityRole="button"
                accessibilityLabel="Import all monograph ingredients"
              >
                {importingAll ? (
                  <ActivityIndicator size="small" color={colors.onPrimary} />
                ) : (
                  <Ionicons name="cloud-download-outline" size={16} color={colors.onPrimary} />
                )}
                <Text style={styles.phActionTextPrimary}>
                  {importingAll ? 'Importing All...' : 'Import All Monograph Ingredients'}
                </Text>
              </TouchableOpacity>
            </View>
          )}

          <View style={styles.phToolbar}>
            <View style={styles.phSearchShell}>
              <Ionicons name="search-outline" size={16} color={colors.text.muted} style={styles.phSearchIcon} />
              <TextInput
                style={styles.phSearchInput}
                placeholder="Search Ayurvedic name, botanical binomial, or monograph ref..."
                placeholderTextColor={colors.text.muted}
                value={search}
                onChangeText={setSearch}
              />
              {isSearching && (
                <ActivityIndicator size="small" color={colors.primary} style={styles.phSearchSpinner} />
              )}
              {search.length > 0 && (
                <TouchableOpacity
                  onPress={() => setSearch('')}
                  style={styles.phClearBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                >
                  <Ionicons name="close-circle" size={15} color={colors.text.muted} />
                </TouchableOpacity>
              )}
            </View>

            {viewTab === 'all' && (
              <View style={styles.phStdRow}>
                {['all', 'API', 'AFI'].map(std => (
                  <FilterChip
                    key={std}
                    label={std === 'all' ? 'All Standards' : std}
                    selected={selectedStandard === std}
                    onPress={() => setSelectedStandard(std)}
                  />
                ))}
              </View>
            )}
          </View>
        </>
      )}
    >
      {loading ? (
        <View style={styles.phCenter}>
          <WorkspaceLoading />
          <Text style={styles.phLoadingText}>Loading Ayurvedic Pharmacopoeia database...</Text>
        </View>
      ) : monographs.length === 0 ? (
        <EmptyState
          icon={viewTab === 'unverified' ? 'checkmark-done-outline' : 'search-outline'}
          title={viewTab === 'unverified' ? 'All pharmacopoeia entries have been verified' : 'No matching monographs'}
          message={viewTab === 'unverified' ? undefined : 'Try a different Ayurvedic name, botanical binomial or monograph reference.'}
        />
      ) : (
        <>
          {monographs.map(m => (
            <View key={m._id} style={[styles.phCard, m.verified === false && styles.phCardPending]}>
              <View style={styles.phCardTop}>
                <View style={styles.phCardHead}>
                  <View style={styles.phNameRow}>
                    <Text style={styles.phName}>{m.ayurvedicName}</Text>
                    <View style={[styles.phBadge, styles.phBadgePrimary]}>
                      <Text style={[styles.phBadgeText, styles.phBadgeTextPrimary]}>
                        {m.pharmacopoeialStandard || 'API'} Monograph
                      </Text>
                    </View>
                    {m.verified === false ? (
                      <View style={[styles.phBadge, styles.phBadgeWarning]}>
                        <Text style={[styles.phBadgeText, styles.phBadgeTextWarning]}>
                          Pending Review (AI-generated)
                        </Text>
                      </View>
                    ) : (
                      <View style={[styles.phBadge, styles.phBadgeSuccess]}>
                        <Text style={[styles.phBadgeText, styles.phBadgeTextSuccess]}>
                          Verified Official
                        </Text>
                      </View>
                    )}
                    {m.isScheduleE1 && (
                      <View style={[styles.phBadge, styles.phBadgeDanger]}>
                        <Text style={[styles.phBadgeText, styles.phBadgeTextDanger]}>
                          Schedule E1 Toxic Herb
                        </Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.phBotanical}>
                    {m.botanicalName} {m.family ? `(${m.family})` : ''}
                  </Text>
                </View>

                <View style={styles.phActions}>
                  {m.verified === false && (
                    <TouchableOpacity
                      style={[styles.phActionBtn, styles.phActionPrimary, verifyingId === m._id && styles.phActionBusy]}
                      disabled={verifyingId === m._id}
                      onPress={() => handleVerify(m)}
                      accessibilityRole="button"
                      accessibilityLabel={`Approve and verify ${m.ayurvedicName}`}
                    >
                      {verifyingId === m._id ? (
                        <ActivityIndicator size="small" color={colors.onPrimary} />
                      ) : (
                        <Ionicons name="checkmark-circle-outline" size={16} color={colors.onPrimary} />
                      )}
                      <Text style={styles.phActionTextPrimary}>Approve & Verify</Text>
                    </TouchableOpacity>
                  )}

                  <TouchableOpacity
                    style={[styles.phActionBtn, styles.phActionSuccess, importingId === m._id && styles.phActionBusy]}
                    disabled={importingId === m._id}
                    onPress={() => handleImportSingle(m)}
                    accessibilityRole="button"
                    accessibilityLabel={`Import ${m.ayurvedicName} to raw materials`}
                  >
                    {importingId === m._id ? (
                      <ActivityIndicator size="small" color={colors.success} />
                    ) : (
                      <Ionicons name="add-circle-outline" size={16} color={colors.success} />
                    )}
                    <Text style={styles.phActionTextSuccess}>Import to Raw Materials</Text>
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.phMetaRow}>
                <Text style={styles.phMetaText}>
                  Part Used: <Text style={styles.phMetaStrong}>{m.partUsed || 'Whole'}</Text>
                </Text>
                {editingRefId === m._id ? (
                  <View style={styles.phRefEdit}>
                    <Text style={styles.phMetaText}>Ref:</Text>
                    <TextInput
                      style={styles.phRefInput}
                      value={refText}
                      onChangeText={setRefText}
                    />
                    <TouchableOpacity
                      onPress={() => handleVerify(m)}
                      style={styles.phRefSave}
                      accessibilityRole="button"
                      accessibilityLabel="Save monograph reference"
                    >
                      <Text style={styles.phRefSaveText}>Save</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <TouchableOpacity
                    onPress={() => { setEditingRefId(m._id); setRefText(m.monographRef || ''); }}
                    style={styles.phRefBtn}
                    accessibilityRole="button"
                    accessibilityLabel={`Edit monograph reference for ${m.ayurvedicName}`}
                  >
                    <Text style={styles.phMetaText}>
                      Ref: <Text style={styles.phMetaStrong}>{m.monographRef || '(Click to edit ref)'}</Text>
                      <Ionicons name="pencil-outline" size={11} color={colors.primary} style={styles.phRefPencil} />
                    </Text>
                  </TouchableOpacity>
                )}
                {m.dosage && (
                  <Text style={styles.phMetaText}>
                    Dosage: <Text style={styles.phMetaStrong}>{m.dosage}</Text>
                  </Text>
                )}
              </View>

              {(m.rasa?.length > 0 || m.virya || m.vipaka) && (
                <View style={styles.phAttrRow}>
                  {m.rasa?.length > 0 && (
                    <View style={styles.phAttrChip}>
                      <Text style={styles.phAttrText}>Rasa: <Text style={styles.phMetaStrong}>{m.rasa.join(', ')}</Text></Text>
                    </View>
                  )}
                  {m.virya && (
                    <View style={styles.phAttrChip}>
                      <Text style={styles.phAttrText}>Virya: <Text style={styles.phMetaStrong}>{m.virya}</Text></Text>
                    </View>
                  )}
                  {m.vipaka && (
                    <View style={styles.phAttrChip}>
                      <Text style={styles.phAttrText}>Vipaka: <Text style={styles.phMetaStrong}>{m.vipaka}</Text></Text>
                    </View>
                  )}
                </View>
              )}

              {m.therapeuticUses?.length > 0 && (
                <View style={styles.phUseRow}>
                  <Text style={styles.phUseLabel}>Therapeutic Uses:</Text>
                  {m.therapeuticUses.map((use: string, uIdx: number) => (
                    <View key={uIdx} style={styles.phUseChip}>
                      <Text style={styles.phUseChipText}>{use}</Text>
                    </View>
                  ))}
                </View>
              )}

              {m.description && (
                <Text style={styles.phDescription}>{m.description}</Text>
              )}
            </View>
          ))}

          {hasMore && viewTab === 'all' && (
            <TouchableOpacity
              style={styles.phLoadMore}
              disabled={loadingMore}
              onPress={handleLoadMore}
              accessibilityRole="button"
              accessibilityLabel="Load more monographs"
            >
              {loadingMore ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <Text style={styles.phLoadMoreText}>Load More Monographs (Page {page + 1})</Text>
              )}
            </TouchableOpacity>
          )}
        </>
      )}
    </AppModal>
  );
}
