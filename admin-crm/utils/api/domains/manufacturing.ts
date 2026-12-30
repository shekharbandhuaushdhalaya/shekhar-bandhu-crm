import type { ApiClient } from '../client';
import { API_BASE, createMutationKey, normalizePaginatedArray } from '../core';
import type { NormalizedPage } from '../core';
import type {
  MrSampleIssuance,
  RawMaterialStockAdjustment,
  RawMaterialPage,
  BMRReport,
  BatchComplaintCluster,
  BatchCompletionResult,
  BatchGenealogy,
  BatchLifecycleCockpit,
  BatchProduction,
  BatchProductionPage,
  BatchQcApprovalResult,
  BatchQcTestsResult,
  BillOfMaterials,
  BillOfMaterialsPage,
  BmrDualEsignResult,
  CertificateOfAnalysis,
  Complaint,
  JobWorkDispatchResult,
  JobWorkReceiveResult,
  JobWorkSummary,
  ManufacturingAnalytics,
  ManufacturingDeviation,
  ManufacturingEquipment,
  ManufacturingUnit,
  MaterialConsumptionReconciliation,
  MaterialDispensing,
  MaterialDispensingInput,
  MrpResponse,
  PackSerialGeneration,
  PackSerialPage,
  PackSerialRevocation,
  PackagingReconciliationReport,
  PackagingReconciliationResult,
  PharmacopoeiaEntry,
  PharmacopoeiaImportResult,
  ProductQualitySpecification,
  DrugLicence,
  DrugLicenceInput,
  DrugLicenceUpdate,
  ProductRecall,
  BomStageInput,
  QualitySpecificationInput,
  ManufacturingEquipmentInput,
  EquipmentCalibrationInput,
  JobWorkDispatchInput,
  JobWorkReceiveInput,
  BmrDualEsignInput,
  TourPlanDoctorSuggestion,
  MrpCreatedPlan,
  RawMaterial,
  RawMaterialEntry,
  RawMaterialGenealogy,
  GenealogySearchResult,
  FirmOperator,
  InternalAudit,
  Sample,
  StabilityStudy,
  TrainingRecord,
  TraceResult,
  VendorQualification,
} from '../types';


// --- Manufacturing Units ---
export async function getManufacturingUnits(this: ApiClient): Promise<ManufacturingUnit[]> {
  const res = await this.request(`${API_BASE}/manufacturing-units`);
  return res.json();
}

export async function createManufacturingUnit(this: ApiClient, data: Partial<ManufacturingUnit>): Promise<ManufacturingUnit> {
  const res = await this.request(`${API_BASE}/manufacturing-units`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('manufacturing-unit-create') }, body: JSON.stringify(data) });
  return res.json();
}

export async function updateManufacturingUnit(this: ApiClient, id: string, data: Partial<ManufacturingUnit>): Promise<ManufacturingUnit> {
  const res = await this.request(`${API_BASE}/manufacturing-units/${id}`, { method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`manufacturing-unit-update-${id}`) }, body: JSON.stringify(data) });
  return res.json();
}

export async function deleteManufacturingUnit(this: ApiClient, id: string): Promise<boolean> {
  const res = await this.request(`${API_BASE}/manufacturing-units/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`manufacturing-unit-delete-${id}`) } });
  return res.ok;
}


// --- Raw Materials ---
export async function getRawMaterials(this: ApiClient, warehouseId?: string, simple?: boolean, search?: string, page?: number, limit?: number): Promise<RawMaterial[] | RawMaterialPage> {
  const params = new URLSearchParams();
  if (warehouseId) params.set('warehouseId', warehouseId);
  if (simple) params.set('simple', 'true');
  if (search) params.set('search', search);
  if (page !== undefined) params.set('page', page.toString());
  if (limit !== undefined) params.set('limit', limit.toString());
  const qs = params.toString();
  const url = qs ? `${API_BASE}/raw-materials?${qs}` : `${API_BASE}/raw-materials`;
  const res = await this.request(url);
  return res.json();
}

export async function getRawMaterialExpiryAlerts(this: ApiClient): Promise<RawMaterialEntry[]> {
  const res = await this.request(`${API_BASE}/raw-materials/expiry-alerts`);
  return res.json();
}

export async function createRawMaterial(this: ApiClient, data: Partial<RawMaterial>): Promise<RawMaterial> {
  const res = await this.request(`${API_BASE}/raw-materials`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('raw-material-create') }, body: JSON.stringify(data) });
  return res.json();
}

export async function updateRawMaterial(this: ApiClient, id: string, data: Partial<RawMaterial>): Promise<RawMaterial> {
  const res = await this.request(`${API_BASE}/raw-materials/${id}`, { method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`raw-material-update-${id}`) }, body: JSON.stringify(data) });
  return res.json();
}

export async function deleteRawMaterial(this: ApiClient, id: string): Promise<{ success: boolean; message?: string }> {
  const res = await this.request(`${API_BASE}/raw-materials/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`raw-material-delete-${id}`) } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to delete raw material');
  }
  return { success: true, message: data.message };
}


// --- Raw Material Entries ---
export async function getRawMaterialEntries(this: ApiClient): Promise<RawMaterialEntry[]>;
export async function getRawMaterialEntries(this: ApiClient, page: number, limit: number, eligibleForQuarantine?: boolean): Promise<{ items: RawMaterialEntry[]; total: number; page: number; limit: number; totalPages: number }>;
export async function getRawMaterialEntries(this: ApiClient, page?: number, limit?: number, eligibleForQuarantine = false): Promise<RawMaterialEntry[] | { items: RawMaterialEntry[]; total: number; page: number; limit: number; totalPages: number }> {
  const params = new URLSearchParams();
  if (page !== undefined) params.set('page', String(page));
  if (limit !== undefined) params.set('limit', String(limit));
  if (eligibleForQuarantine) params.set('eligibleForQuarantine', 'true');
  const query = params.toString() ? `?${params.toString()}` : '';
  const res = await this.request(`${API_BASE}/raw-materials/entries${query}`);
  const payload = await res.json();
  return page !== undefined ? normalizePaginatedArray<RawMaterialEntry>(payload, page, limit || 50) : payload;
}

export async function inwardRawMaterial(this: ApiClient, data: { rawMaterialId: string; batchNo: string; qty: number; purchaseRate: number; vendorId?: string; vendorName?: string; expiryDate?: string }, idempotencyKey?: string): Promise<RawMaterialEntry> {
  const res = await this.request(`${API_BASE}/raw-materials/entries`, { method: 'POST', headers: { 'Idempotency-Key': idempotencyKey || createMutationKey('raw-material-entry') }, body: JSON.stringify(data) });
  return res.json();
}

export async function deleteRawMaterialEntry(this: ApiClient, id: string): Promise<boolean> {
  const res = await this.request(`${API_BASE}/raw-materials/entries/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`raw-material-entry-delete-${id}`) } });
  return res.ok;
}

export async function adjustRawMaterialStock(this: ApiClient, id: string, newStockLevel: number, reason: string, idempotencyKey?: string): Promise<RawMaterialStockAdjustment> {
  const res = await this.request(`${API_BASE}/raw-materials/${id}/adjust-stock`, {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey || createMutationKey(`raw-material-adjust-${id}`) },
    body: JSON.stringify({ newStockLevel, reason })
  });
  return res.json();
}


// --- Bill of Materials (BOM) ---
export async function getBOMs(this: ApiClient, page?: number, limit?: number): Promise<BillOfMaterials[] | BillOfMaterialsPage> {
  const params = new URLSearchParams();
  if (page !== undefined) params.append('page', page.toString());
  if (limit !== undefined) params.append('limit', limit.toString());
  const query = params.toString() ? `?${params.toString()}` : '';
  const res = await this.request(`${API_BASE}/bom${query}`);
  return res.json();
}

export async function getBOMForProduct(this: ApiClient, productId: string): Promise<BillOfMaterials | null> {
  try {
    const res = await this.request(`${API_BASE}/bom/${productId}`);
    return res.json();
  } catch {
    return null;
  }
}

export async function configureBOM(this: ApiClient, data: { productId: string; batchYieldSize: number; ingredients: { rawMaterialId: string; qtyRequired: number; itemType?: string; stageName?: string }[]; isActive?: boolean; productionNotes?: string; overheadCost?: number; stages?: BomStageInput[]; defaultProductionType?: string; defaultJobWorkMode?: string; defaultPackagingMode?: string; defaultJobWorkerId?: string | null; recipeName?: string; isDefault?: boolean }): Promise<BillOfMaterials> {
  const res = await this.request(`${API_BASE}/bom`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`bom-create-${data.productId}`) }, body: JSON.stringify(data) });
  return res.json();
}

export async function deleteBOM(this: ApiClient, id: string): Promise<boolean> {
  const res = await this.request(`${API_BASE}/bom/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`bom-delete-${id}`) } });
  return res.ok;
}


// --- Batch Production ---
export async function getBatchProductions(this: ApiClient, page?: number, limit?: number, search?: string): Promise<BatchProduction[] | BatchProductionPage> {
  const params = new URLSearchParams();
  if (page !== undefined && limit !== undefined) {
    params.append('limit', limit.toString());
    params.append('skip', ((page - 1) * limit).toString());
  }
  if (search?.trim()) params.append('search', search.trim());
  const qs = params.toString();
  const url = qs ? `${API_BASE}/batch-productions?${qs}` : `${API_BASE}/batch-productions`;
  const res = await this.request(url);
  return res.json();
}

export async function startBatchProduction(this: ApiClient, data: { productId: string; plannedQty: number; batchNo: string; manufacturingUnitId: string; productionType?: string; jobWorkMode?: string; packagingMode?: string; jobWorkerId?: string | null; jobWorkerName?: string; jobWorkerChallanRef?: string; bomId?: string; expiryDate?: string | null; plannedYields?: { productId: string; plannedQty: number; size?: string }[] }): Promise<BatchProduction> {
  const res = await this.request(`${API_BASE}/batch-productions`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('batch-production-create') }, body: JSON.stringify(data) });
  return res.json();
}

export async function getMaterialDispensings(this: ApiClient, id: string): Promise<MaterialDispensing[]> {
  const res = await this.request(`${API_BASE}/batch-productions/${id}/dispensings`);
  return res.json();
}

export async function createMaterialDispensing(this: ApiClient, id: string, stageIndex: number, items: MaterialDispensingInput[]): Promise<MaterialDispensing> {
  const res = await this.request(`${API_BASE}/batch-productions/${id}/dispensings`, {
    method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`material-dispensing-create-${id}`) }, body: JSON.stringify({ stageIndex, items })
  });
  return res.json();
}

export async function verifyMaterialDispensing(this: ApiClient, id: string, dispensingId: string, notes = ''): Promise<MaterialDispensing> {
  const res = await this.request(`${API_BASE}/batch-productions/${id}/dispensings/${dispensingId}/verify`, {
    method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`material-dispensing-verify-${id}-${dispensingId}`) }, body: JSON.stringify({ notes })
  });
  return res.json();
}

export async function getPackSerialisation(this: ApiClient, batchId: string, page = 1, limit = 50): Promise<PackSerialPage> {
  const res = await this.request(`${API_BASE}/batch-productions/${batchId}/pack-serialisation?page=${page}&limit=${limit}`);
  return res.json();
}

export async function generatePackSerialisation(this: ApiClient, batchId: string): Promise<PackSerialGeneration> {
  const res = await this.request(`${API_BASE}/batch-productions/${batchId}/pack-serialisation/generate`, {
    method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`pack-serials-generate-${batchId}`) }
  });
  return res.json();
}

export async function revokePackSerial(this: ApiClient, batchId: string, serialId: string, reason: string): Promise<PackSerialRevocation> {
  const res = await this.request(`${API_BASE}/batch-productions/${batchId}/pack-serialisation/${serialId}/revoke`, {
    method: 'PATCH',
    headers: { 'Idempotency-Key': createMutationKey(`pack-serial-revoke-${serialId}`) },
    body: JSON.stringify({ reason })
  });
  return res.json();
}

export async function advanceStage(this: ApiClient, id: string, stageIndex: number, data: { status?: string; notes?: string; completedBy?: string; lossReason?: string; actualYieldQty?: number; yields?: { productId: string; actualYieldQty: number; packing?: number; size?: string }[] }): Promise<BatchProduction> {
  const res = await this.request(`${API_BASE}/batch-productions/${id}/stage/${stageIndex}`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`batch-stage-update-${id}-${stageIndex}`) }, body: JSON.stringify(data) });
  return res.json();
}

export async function verifyBatchStage(this: ApiClient, id: string, stageIndex: number): Promise<BatchProduction> {
  const res = await this.request(`${API_BASE}/batch-productions/${id}/stage/${stageIndex}/verify`, {
    method: 'PATCH',
    headers: { 'Idempotency-Key': createMutationKey(`batch-stage-verify-${id}-${stageIndex}`) },
    body: JSON.stringify({})
  });
  return res.json();
}

export async function completeBatchProduction(this: ApiClient, id: string, data: { actualYieldQty: number; wasteQty?: number; wasteReason?: string; qcNotes: string; qcPassedBy?: string; packing?: number; yields?: { productId: string; actualYieldQty: number; packing?: number; size?: string }[]; warehouseId: string; qcStatus?: string; organoleptic?: string; moistureContent?: number | null; ashValue?: number | null; pHValue?: number | null; disintegrationTime?: number | null; heavyMetals?: string; microbialLimit?: string; labReportRef?: string; jobWorkerCertificateRef?: string; coaDocumentRef?: string; jobWorkCharges?: number }): Promise<BatchCompletionResult> {
  const res = await this.request(`${API_BASE}/batch-productions/${id}/complete`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`batch-complete-${id}`) }, body: JSON.stringify(data) });
  return res.json();
}

export async function recordBatchQcTests(this: ApiClient, id: string, data: { qcSpecificationId?: string; tests: Array<{
    code: string; result?: string; numericResult?: number; status: 'pass' | 'fail'; remarks?: string;
  }> }): Promise<BatchQcTestsResult> {
  const res = await this.request(`${API_BASE}/batch-productions/${id}/qc-tests`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`batch-qc-tests-${id}`) }, body: JSON.stringify(data) });
  return res.json();
}

export async function approveBatchQcDisposition(this: ApiClient, id: string, notes: string): Promise<BatchQcApprovalResult> {
  const res = await this.request(`${API_BASE}/batch-productions/${id}/qc-approval`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`batch-qc-approval-${id}`) }, body: JSON.stringify({ notes }) });
  return res.json();
}

export async function releaseBatchProduction(this: ApiClient, id: string): Promise<BatchProduction> {
  const res = await this.request(`${API_BASE}/batch-productions/${id}/release`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`batch-release-${id}`) } });
  return res.json();
}

export async function cancelBatchProduction(this: ApiClient, id: string): Promise<BatchProduction> {
  const res = await this.request(`${API_BASE}/batch-productions/${id}/cancel`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`batch-cancel-${id}`) } });
  return res.json();
}

export async function getBatchGenealogy(this: ApiClient, id: string): Promise<BatchGenealogy> {
  const res = await this.request(`${API_BASE}/batch-productions/${id}/genealogy`);
  return res.json();
}

export async function getRawMaterialGenealogy(this: ApiClient, id: string): Promise<RawMaterialGenealogy> {
  const res = await this.request(`${API_BASE}/raw-materials/${id}/genealogy`);
  return res.json();
}

export async function searchGenealogy(this: ApiClient, query: string): Promise<GenealogySearchResult> {
  const res = await this.request(`${API_BASE}/batch-productions/genealogy/search?q=${encodeURIComponent(query)}`);
  return res.json();
}

export async function traceBatch(this: ApiClient, batchNo: string): Promise<TraceResult> {
  const res = await this.request(`${API_BASE}/trace/${encodeURIComponent(batchNo)}`);
  return res.json();
}

export async function getBatchLifecycleCockpit(this: ApiClient, id: string): Promise<BatchLifecycleCockpit> {
  const res = await this.request(`${API_BASE}/batch-productions/${encodeURIComponent(id)}/cockpit`);
  return res.json();
}

export async function getBMRReport(this: ApiClient, id: string): Promise<BMRReport> {
  const res = await this.request(`${API_BASE}/batch-productions/${id}/bmr-report`);
  return res.json();
}

export async function getQualitySpecifications(this: ApiClient, productId?: string, page = 1, limit = 50): Promise<NormalizedPage<ProductQualitySpecification>> {
  const q = `${productId ? `productId=${encodeURIComponent(productId)}&` : ''}page=${page}&limit=${limit}`;
  const res = await this.request(`${API_BASE}/manufacturing/quality-specifications?${q}`);
  return normalizePaginatedArray<ProductQualitySpecification>(await res.json(), page, limit);
}

export async function getDrugLicences(this: ApiClient): Promise<DrugLicence[]> {
  const res = await this.request(`${API_BASE}/drug-licenses`); return res.json();
}

export async function createDrugLicence(this: ApiClient, data: DrugLicenceInput): Promise<DrugLicence> {
  const res = await this.request(`${API_BASE}/drug-licenses`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('drug-licence-create') }, body: JSON.stringify(data) }); return res.json();
}

export async function updateDrugLicence(this: ApiClient, id: string, data: DrugLicenceUpdate): Promise<DrugLicence> {
  const res = await this.request(`${API_BASE}/drug-licenses/${id}`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`drug-licence-update-${id}`) }, body: JSON.stringify(data) }); return res.json();
}

export async function createQualitySpecification(this: ApiClient, data: QualitySpecificationInput): Promise<ProductQualitySpecification> {
  const res = await this.request(`${API_BASE}/manufacturing/quality-specifications`, { method:'POST', headers: { 'Idempotency-Key': createMutationKey('quality-specification-create') }, body:JSON.stringify(data) }); return res.json();
}

export async function approveQualitySpecification(this: ApiClient, id: string): Promise<ProductQualitySpecification> {
  const res = await this.request(`${API_BASE}/manufacturing/quality-specifications/${id}/approve`, { method:'PATCH', headers: { 'Idempotency-Key': createMutationKey(`quality-specification-approve-${id}`) } }); return res.json();
}

export async function getManufacturingEquipment(this: ApiClient): Promise<ManufacturingEquipment[]> { const res=await this.request(`${API_BASE}/manufacturing/equipment`); return res.json(); }

export async function createManufacturingEquipment(this: ApiClient, data: ManufacturingEquipmentInput): Promise<ManufacturingEquipment> {
  const res = await this.request(`${API_BASE}/manufacturing/equipment`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('manufacturing-equipment-create') }, body: JSON.stringify(data) });
  return res.json();
}

export async function calibrateEquipment(this: ApiClient, id: string, data: EquipmentCalibrationInput): Promise<ManufacturingEquipment> {
  const res = await this.request(`${API_BASE}/manufacturing/equipment/${id}/calibrate`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`equipment-calibrate-${id}`) }, body: JSON.stringify(data) });
  return res.json();
}

export async function getManufacturingDeviations(this: ApiClient, page = 1, limit = 50): Promise<NormalizedPage<ManufacturingDeviation>> { const res=await this.request(`${API_BASE}/manufacturing/deviations?page=${page}&limit=${limit}`); return normalizePaginatedArray<ManufacturingDeviation>(await res.json(), page, limit); }

export async function resolveManufacturingDeviation(this: ApiClient, id: string, data: { rootCause: string; correctiveAction: string; preventiveAction: string }): Promise<ManufacturingDeviation> {
  const res = await this.request(`${API_BASE}/manufacturing/deviations/${id}/signoff`, {
    method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`manufacturing-deviation-resolve-${id}`) }, body: JSON.stringify({ status: 'resolved', ...data })
  });
  return res.json();
}

export async function verifyManufacturingDeviationClosure(this: ApiClient, id: string, data: { effectivenessCheck: string; effectivenessEvidenceRef: string }): Promise<ManufacturingDeviation> {
  const res = await this.request(`${API_BASE}/manufacturing/deviations/${id}/verify-closure`, {
    method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`manufacturing-deviation-verify-${id}`) }, body: JSON.stringify(data)
  });
  return res.json();
}

export async function getStabilityStudies(this: ApiClient, page = 1, limit = 50): Promise<NormalizedPage<StabilityStudy>> { const res=await this.request(`${API_BASE}/stability-studies?page=${page}&limit=${limit}`); return normalizePaginatedArray<StabilityStudy>(await res.json(), page, limit); }

export async function getRecalls(this: ApiClient, page = 1, limit = 50): Promise<NormalizedPage<ProductRecall>> { const res=await this.request(`${API_BASE}/recalls?page=${page}&limit=${limit}`); return normalizePaginatedArray<ProductRecall>(await res.json(), page, limit); }

export async function getVendorQualifications(this: ApiClient, page = 1, limit = 50): Promise<NormalizedPage<VendorQualification>> { const res=await this.request(`${API_BASE}/vendor-qualifications?page=${page}&limit=${limit}`); return normalizePaginatedArray<VendorQualification>(await res.json(), page, limit); }

export async function getBatchCoA(this: ApiClient, id: string): Promise<CertificateOfAnalysis> {
  const res = await this.request(`${API_BASE}/batch-productions/${id}/coa`);
  return res.json();
}

export async function getPharmacopoeia(this: ApiClient, search?: string, standard?: string, options?: { all?: boolean; page?: number; limit?: number }): Promise<PharmacopoeiaEntry[]> {
  const params = new URLSearchParams();
  if (search) params.set('search', search);
  if (standard && standard !== 'all') params.set('standard', standard);
  if (options?.all) params.set('all', 'true');
  if (options?.page) params.set('page', String(options.page));
  if (options?.limit) params.set('limit', String(options.limit));
  const qs = params.toString();
  const url = qs ? `${API_BASE}/pharmacopoeia?${qs}` : `${API_BASE}/pharmacopoeia`;
  const res = await this.request(url);
  return res.json();
}

export async function searchPharmacopoeia(this: ApiClient, query: string): Promise<PharmacopoeiaEntry[]> {
  if (!query || !query.trim()) return [];
  const res = await this.request(`${API_BASE}/pharmacopoeia/search?q=${encodeURIComponent(query.trim())}`);
  return res.json();
}

export async function importPharmacopoeiaToRawMaterials(this: ApiClient, data: { monographId?: string; importAll?: boolean }): Promise<PharmacopoeiaImportResult> {
  const res = await this.request(`${API_BASE}/pharmacopoeia/import-to-raw-materials`, {
    method: 'POST', headers: { 'Idempotency-Key': createMutationKey('pharmacopoeia-import') }, body: JSON.stringify(data)
  });
  return res.json();
}

export async function getUnverifiedPharmacopoeia(this: ApiClient): Promise<PharmacopoeiaEntry[]> {
  const res = await this.request(`${API_BASE}/pharmacopoeia/unverified`);
  return res.json();
}

export async function verifyPharmacopoeia(this: ApiClient, id: string, data?: { monographRef?: string }): Promise<PharmacopoeiaEntry> {
  const res = await this.request(`${API_BASE}/pharmacopoeia/${id}/verify`, {
    method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`pharmacopoeia-verify-${id}`) }, body: JSON.stringify(data || {})
  });
  return res.json();
}

export async function issueSampleToDoctor(this: ApiClient, data: { mrId: string; doctorId: string; productId: string; qty: number; unitCost?: number; date?: string }): Promise<MrSampleIssuance> {
  const res = await this.request(`${API_BASE}/medical-reps/sample-stock/issue-to-doctor`, {
    method: 'POST', headers: { 'Idempotency-Key': createMutationKey('sample-doctor') }, body: JSON.stringify(data)
  });
  return res.json();
}

export async function getDoctorSampleROI(this: ApiClient, doctorId: string): Promise<{ totalSampleCost: number; totalRxRevenue: number; roiRatio: number; invoiceCount: number }> {
  const res = await this.request(`${API_BASE}/doctors/${doctorId}/sample-roi`);
  return res.json();
}

export async function getMRSampleROI(this: ApiClient, mrId: string): Promise<{ mrId: string; mrName: string; doctorCount: number; totalSampleCost: number; totalRxRevenue: number; roiRatio: number; invoiceCount: number }> {
  const res = await this.request(`${API_BASE}/medical-reps/${mrId}/sample-roi`);
  return res.json();
}

export async function getTourPlanSuggestions(this: ApiClient, mrId: string, date: string, lat?: number, lng?: number): Promise<{ mrId: string; date: string; dayOfWeek: string; suggestedCount: number; doctors: TourPlanDoctorSuggestion[] }> {
  const params = new URLSearchParams({ mrId, date });
  if (lat !== undefined) params.set('lat', lat.toString());
  if (lng !== undefined) params.set('lng', lng.toString());
  const res = await this.request(`${API_BASE}/medical-reps/tour-plans/suggest?${params}`);
  return res.json();
}

export async function getManufacturingAnalytics(this: ApiClient, from?: string, to?: string, snapshotDate?: string): Promise<ManufacturingAnalytics> {
  const params = new URLSearchParams();
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  if (snapshotDate) params.set('snapshotDate', snapshotDate);
  const query = params.toString() ? `?${params.toString()}` : '';
  const res = await this.request(`${API_BASE}/analytics/manufacturing${query}`);
  return res.json();
}

export async function getProductionMaterialConsumptionReconciliation(this: ApiClient, from?: string, to?: string, limit = 500): Promise<MaterialConsumptionReconciliation> {
  const params = new URLSearchParams();
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  params.set('limit', String(limit));
  const query = params.toString() ? '?' + params.toString() : '';
  const res = await this.request(API_BASE + '/batch-productions/reconciliation/material-consumption' + query);
  return res.json();
}

export async function getMaterialRequirementsPlan(this: ApiClient): Promise<MrpResponse> {
  const res = await this.request(`${API_BASE}/analytics/material-requirements-plan`);
  return res.json();
}

export async function createProductionPlansFromMRP(this: ApiClient, productIds?: string[]): Promise<{ message: string; count: number; plans: MrpCreatedPlan[] }> {
  const res = await this.request(`${API_BASE}/analytics/material-requirements-plan/create-production-plans`, {
    method: 'POST',
    headers: { 'Idempotency-Key': createMutationKey('mrp-create-production-plans') },
    body: JSON.stringify({ productIds })
  });
  return res.json();
}


// --- Complaints & Returns ---
export async function getComplaints(this: ApiClient, status = 'all', type = 'all', search = '', page?: number, limit?: number): Promise<Complaint[] | { items: Complaint[]; total: number; page: number; limit: number; totalPages: number }> {
  const params = new URLSearchParams({ status, type, search });
  if (page !== undefined) params.set('page', String(page));
  if (limit !== undefined) params.set('limit', String(limit));
  const res = await this.request(`${API_BASE}/complaints?${params.toString()}`);
  const payload = await res.json();
  return page !== undefined ? normalizePaginatedArray<Complaint>(payload, page, limit || 25) : payload;
}

export async function createComplaint(this: ApiClient, data: Partial<Complaint>): Promise<Complaint> {
  const res = await this.request(`${API_BASE}/complaints`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('complaint-create') }, body: JSON.stringify(data) });
  return res.json();
}

export async function updateComplaint(this: ApiClient, id: string, data: Partial<Complaint>): Promise<Complaint> {
  const res = await this.request(`${API_BASE}/complaints/${id}`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`complaint-update-${id}`) }, body: JSON.stringify(data) });
  return res.json();
}

export async function deleteComplaint(this: ApiClient, id: string): Promise<boolean> {
  const res = await this.request(`${API_BASE}/complaints/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`complaint-delete-${id}`) } });
  return res.ok;
}


// --- Samples ---
export async function getSamples(this: ApiClient, status = 'all', search = '', page?: number, limit?: number): Promise<Sample[] | { items: Sample[]; total: number; page: number; limit: number; totalPages: number }> {
  const params = new URLSearchParams({ status, search });
  if (page !== undefined) params.set('page', String(page));
  if (limit !== undefined) params.set('limit', String(limit));
  const res = await this.request(`${API_BASE}/samples?${params.toString()}`);
  const payload = await res.json();
  return page !== undefined ? normalizePaginatedArray<Sample>(payload, page, limit || 25) : payload;
}

export async function createSample(this: ApiClient, data: Partial<Sample>): Promise<Sample> {
  const res = await this.request(`${API_BASE}/samples`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('sample-create') }, body: JSON.stringify(data) });
  return res.json();
}

export async function updateSample(this: ApiClient, id: string, data: Partial<Sample>): Promise<Sample> {
  const res = await this.request(`${API_BASE}/samples/${id}`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`sample-update-${id}`) }, body: JSON.stringify(data) });
  return res.json();
}

export async function deleteSample(this: ApiClient, id: string): Promise<boolean> {
  const res = await this.request(`${API_BASE}/samples/${id}`, { method: 'DELETE' });
  return res.ok;
}


// ─── Manufacturing Advanced API Methods ───
export async function submitLabelReconciliation(this: ApiClient, batchId: string, items: unknown[]): Promise<PackagingReconciliationResult> {
  const res = await this.request(`${API_BASE}/batch-productions/${batchId}/label-reconciliation`, {
    method: 'POST',
    headers: { 'Idempotency-Key': createMutationKey(`batch-label-reconciliation-${batchId}`) },
    body: JSON.stringify({ items })
  });
  return res.json();
}

export async function getLabelReconciliationReport(this: ApiClient, batchId: string): Promise<PackagingReconciliationReport> {
  const res = await this.request(`${API_BASE}/batch-productions/${batchId}/label-reconciliation-report`);
  return res.json();
}

export async function getJobWorkSummary(this: ApiClient): Promise<JobWorkSummary> {
  const res = await this.request(`${API_BASE}/batch-productions/job-work-summary`);
  return res.json();
}

export async function dispatchJobWork(this: ApiClient, batchId: string, payload: JobWorkDispatchInput): Promise<JobWorkDispatchResult> {
  const res = await this.request(`${API_BASE}/batch-productions/${batchId}/job-work/dispatch`, {
    method: 'POST',
    headers: { 'Idempotency-Key': createMutationKey(`batch-job-work-dispatch-${batchId}`) },
    body: JSON.stringify(payload)
  });
  return res.json();
}

export async function receiveJobWork(this: ApiClient, batchId: string, payload: JobWorkReceiveInput): Promise<JobWorkReceiveResult> {
  const res = await this.request(`${API_BASE}/batch-productions/${batchId}/job-work/receive`, {
    method: 'POST',
    headers: { 'Idempotency-Key': createMutationKey(`batch-job-work-receive-${batchId}`) },
    body: JSON.stringify(payload)
  });
  return res.json();
}

export async function submitBmrDualEsign(this: ApiClient, batchId: string, stageIndex: number, payload: BmrDualEsignInput): Promise<BmrDualEsignResult> {
  const res = await this.request(`${API_BASE}/batch-productions/${batchId}/stages/${stageIndex}/dual-esign`, {
    method: 'POST',
    headers: { 'Idempotency-Key': createMutationKey(`batch-dual-esign-${batchId}-${stageIndex}`) },
    body: JSON.stringify(payload)
  });
  return res.json();
}

export async function getBatchComplaintClusters(this: ApiClient): Promise<BatchComplaintCluster[]> {
  const res = await this.request(`${API_BASE}/complaints/batch-clusters`);
  return res.json();
}

// --- Internal audits and training records (manufacturing:audit) ---
export async function getFirmOperators(this: ApiClient): Promise<FirmOperator[]> {
  const res = await this.request(`${API_BASE}/manufacturing/quality-audits/operators`);
  return res.json();
}

export async function getInternalAudits(this: ApiClient, status?: string): Promise<InternalAudit[]> {
  const params = new URLSearchParams({ limit: '100' });
  if (status && status !== 'all') params.set('status', status);
  const qs = params.toString();
  const res = await this.request(`${API_BASE}/manufacturing/quality-audits/internal-audits${qs ? `?${qs}` : ''}`);
  return res.json();
}

export async function createInternalAudit(this: ApiClient, data: { manufacturingUnitId: string; scheduledDate: string; scope?: string }): Promise<InternalAudit> {
  const res = await this.request(`${API_BASE}/manufacturing/quality-audits/internal-audits`, {
    method: 'POST',
    headers: { 'Idempotency-Key': createMutationKey('internal-audit-create') },
    body: JSON.stringify(data),
  });
  return res.json();
}

export async function updateInternalAudit(
  this: ApiClient,
  id: string,
  data: { status?: 'in_progress' | 'completed'; completedDate?: string; findings?: InternalAudit['findings'] },
): Promise<InternalAudit> {
  const res = await this.request(`${API_BASE}/manufacturing/quality-audits/internal-audits/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Idempotency-Key': createMutationKey(`internal-audit-update-${id}`) },
    body: JSON.stringify(data),
  });
  return res.json();
}

export async function getTrainingRecords(this: ApiClient): Promise<TrainingRecord[]> {
  const res = await this.request(`${API_BASE}/manufacturing/quality-audits/training-records?limit=100`);
  return res.json();
}

// The release gate only accepts independently verified evidence, so recording training without a
// second person able to verify it would leave the operator unable to complete any stage.
export async function verifyTrainingRecord(
  this: ApiClient,
  id: string,
  data: { status: 'verified' | 'rejected'; notes?: string },
): Promise<TrainingRecord> {
  const res = await this.request(`${API_BASE}/manufacturing/training-records/${encodeURIComponent(id)}/verify`, {
    method: 'PATCH',
    headers: { 'Idempotency-Key': createMutationKey(`training-verify-${id}`) },
    body: JSON.stringify(data),
  });
  return res.json();
}

export async function createTrainingRecord(this: ApiClient, data: {
  userId: string; topic: string; trainedOn: string; validUntil: string; certificateRef: string;
}): Promise<TrainingRecord> {
  const res = await this.request(`${API_BASE}/manufacturing/quality-audits/training-records`, {
    method: 'POST',
    headers: { 'Idempotency-Key': createMutationKey('training-record-create') },
    body: JSON.stringify(data),
  });
  return res.json();
}

// --- Controlled correction of a released batch (manufacturing:correctReleased) ---
export async function correctReleasedBatch(
  this: ApiClient,
  id: string,
  data: { reason: string; updates: { qcNotes?: string; notes?: string } },
): Promise<{ message: string; batch: Record<string, unknown> }> {
  const res = await this.request(`${API_BASE}/batch-productions/${encodeURIComponent(id)}/correct`, {
    method: 'PATCH',
    headers: { 'Idempotency-Key': createMutationKey(`batch-correct-${id}`) },
    body: JSON.stringify(data),
  });
  return res.json();
}

declare module '../client' {
  interface ApiClient {
    getManufacturingUnits(): Promise<ManufacturingUnit[]>;
    createManufacturingUnit(data: Partial<ManufacturingUnit>): Promise<ManufacturingUnit>;
    updateManufacturingUnit(id: string, data: Partial<ManufacturingUnit>): Promise<ManufacturingUnit>;
    deleteManufacturingUnit(id: string): Promise<boolean>;
    getRawMaterials(warehouseId?: string, simple?: boolean, search?: string, page?: number, limit?: number): Promise<RawMaterial[] | RawMaterialPage>;
    getRawMaterialExpiryAlerts(): Promise<RawMaterialEntry[]>;
    createRawMaterial(data: Partial<RawMaterial>): Promise<RawMaterial>;
    updateRawMaterial(id: string, data: Partial<RawMaterial>): Promise<RawMaterial>;
    deleteRawMaterial(id: string): Promise<{ success: boolean; message?: string }>;
    getRawMaterialEntries(): Promise<RawMaterialEntry[]>;
    getRawMaterialEntries(page: number, limit: number, eligibleForQuarantine?: boolean): Promise<{ items: RawMaterialEntry[]; total: number; page: number; limit: number; totalPages: number }>;
    getRawMaterialEntries(page?: number, limit?: number, eligibleForQuarantine?: boolean): Promise<RawMaterialEntry[] | { items: RawMaterialEntry[]; total: number; page: number; limit: number; totalPages: number }>;
    inwardRawMaterial(data: { rawMaterialId: string; batchNo: string; qty: number; purchaseRate: number; vendorId?: string; vendorName?: string; expiryDate?: string }, idempotencyKey?: string): Promise<RawMaterialEntry>;
    deleteRawMaterialEntry(id: string): Promise<boolean>;
    adjustRawMaterialStock(id: string, newStockLevel: number, reason: string, idempotencyKey?: string): Promise<RawMaterialStockAdjustment>;
    getBOMs(page?: number, limit?: number): Promise<BillOfMaterials[] | BillOfMaterialsPage>;
    getBOMForProduct(productId: string): Promise<BillOfMaterials | null>;
    configureBOM(data: { productId: string; batchYieldSize: number; ingredients: { rawMaterialId: string; qtyRequired: number; itemType?: string; stageName?: string }[]; isActive?: boolean; productionNotes?: string; overheadCost?: number; stages?: BomStageInput[]; defaultProductionType?: string; defaultJobWorkMode?: string; defaultPackagingMode?: string; defaultJobWorkerId?: string | null; recipeName?: string; isDefault?: boolean }): Promise<BillOfMaterials>;
    deleteBOM(id: string): Promise<boolean>;
    getBatchProductions(page?: number, limit?: number, search?: string): Promise<BatchProduction[] | BatchProductionPage>;
    startBatchProduction(data: { productId: string; plannedQty: number; batchNo: string; manufacturingUnitId: string; productionType?: string; jobWorkMode?: string; packagingMode?: string; jobWorkerId?: string | null; jobWorkerName?: string; jobWorkerChallanRef?: string; bomId?: string; expiryDate?: string | null; plannedYields?: { productId: string; plannedQty: number; size?: string }[] }): Promise<BatchProduction>;
    getMaterialDispensings(id: string): Promise<MaterialDispensing[]>;
    createMaterialDispensing(id: string, stageIndex: number, items: MaterialDispensingInput[]): Promise<MaterialDispensing>;
    verifyMaterialDispensing(id: string, dispensingId: string, notes?: string): Promise<MaterialDispensing>;
    getPackSerialisation(batchId: string, page?: number, limit?: number): Promise<PackSerialPage>;
    generatePackSerialisation(batchId: string): Promise<PackSerialGeneration>;
    revokePackSerial(batchId: string, serialId: string, reason: string): Promise<PackSerialRevocation>;
    verifyBatchStage(id: string, stageIndex: number): Promise<BatchProduction>;
    advanceStage(id: string, stageIndex: number, data: { status?: string; notes?: string; completedBy?: string; lossReason?: string; actualYieldQty?: number; yields?: { productId: string; actualYieldQty: number; packing?: number; size?: string }[] }): Promise<BatchProduction>;
    completeBatchProduction(id: string, data: { actualYieldQty: number; wasteQty?: number; wasteReason?: string; qcNotes: string; qcPassedBy?: string; packing?: number; yields?: { productId: string; actualYieldQty: number; packing?: number; size?: string }[]; warehouseId: string; qcStatus?: string; organoleptic?: string; moistureContent?: number | null; ashValue?: number | null; pHValue?: number | null; disintegrationTime?: number | null; heavyMetals?: string; microbialLimit?: string; labReportRef?: string; jobWorkerCertificateRef?: string; coaDocumentRef?: string; jobWorkCharges?: number }): Promise<BatchCompletionResult>;
    recordBatchQcTests(id: string, data: { qcSpecificationId?: string; tests: Array<{ code: string; result?: string; numericResult?: number; status: 'pass' | 'fail'; remarks?: string; }> }): Promise<BatchQcTestsResult>;
    approveBatchQcDisposition(id: string, notes: string): Promise<BatchQcApprovalResult>;
    releaseBatchProduction(id: string): Promise<BatchProduction>;
    cancelBatchProduction(id: string): Promise<BatchProduction>;
    getBatchGenealogy(id: string): Promise<BatchGenealogy>;
    getRawMaterialGenealogy(id: string): Promise<RawMaterialGenealogy>;
    searchGenealogy(query: string): Promise<GenealogySearchResult>;
    traceBatch(batchNo: string): Promise<TraceResult>;
    getBatchLifecycleCockpit(id: string): Promise<BatchLifecycleCockpit>;
    getBMRReport(id: string): Promise<BMRReport>;
    getDrugLicences(): Promise<DrugLicence[]>;
    createDrugLicence(data: DrugLicenceInput): Promise<DrugLicence>;
    updateDrugLicence(id: string, data: DrugLicenceUpdate): Promise<DrugLicence>;
    getQualitySpecifications(productId?: string, page?: number, limit?: number): Promise<NormalizedPage<ProductQualitySpecification>>;
    createQualitySpecification(data: QualitySpecificationInput): Promise<ProductQualitySpecification>;
    approveQualitySpecification(id: string): Promise<ProductQualitySpecification>;
    getManufacturingEquipment(): Promise<ManufacturingEquipment[]>;
    createManufacturingEquipment(data: ManufacturingEquipmentInput): Promise<ManufacturingEquipment>;
    calibrateEquipment(id: string, data: EquipmentCalibrationInput): Promise<ManufacturingEquipment>;
    getManufacturingDeviations(page?: number, limit?: number): Promise<NormalizedPage<ManufacturingDeviation>>;
    resolveManufacturingDeviation(id: string, data: { rootCause: string; correctiveAction: string; preventiveAction: string }): Promise<ManufacturingDeviation>;
    verifyManufacturingDeviationClosure(id: string, data: { effectivenessCheck: string; effectivenessEvidenceRef: string }): Promise<ManufacturingDeviation>;
    getStabilityStudies(page?: number, limit?: number): Promise<NormalizedPage<StabilityStudy>>;
    getRecalls(page?: number, limit?: number): Promise<NormalizedPage<ProductRecall>>;
    getVendorQualifications(page?: number, limit?: number): Promise<NormalizedPage<VendorQualification>>;
    getBatchCoA(id: string): Promise<CertificateOfAnalysis>;
    getPharmacopoeia(search?: string, standard?: string, options?: { all?: boolean; page?: number; limit?: number }): Promise<PharmacopoeiaEntry[]>;
    searchPharmacopoeia(query: string): Promise<PharmacopoeiaEntry[]>;
    importPharmacopoeiaToRawMaterials(data: { monographId?: string; importAll?: boolean }): Promise<PharmacopoeiaImportResult>;
    getUnverifiedPharmacopoeia(): Promise<PharmacopoeiaEntry[]>;
    verifyPharmacopoeia(id: string, data?: { monographRef?: string }): Promise<PharmacopoeiaEntry>;
    issueSampleToDoctor(data: { mrId: string; doctorId: string; productId: string; qty: number; unitCost?: number; date?: string }): Promise<MrSampleIssuance>;
    getDoctorSampleROI(doctorId: string): Promise<{ totalSampleCost: number; totalRxRevenue: number; roiRatio: number; invoiceCount: number }>;
    getMRSampleROI(mrId: string): Promise<{ mrId: string; mrName: string; doctorCount: number; totalSampleCost: number; totalRxRevenue: number; roiRatio: number; invoiceCount: number }>;
    getTourPlanSuggestions(mrId: string, date: string, lat?: number, lng?: number): Promise<{ mrId: string; date: string; dayOfWeek: string; suggestedCount: number; doctors: TourPlanDoctorSuggestion[] }>;
    getManufacturingAnalytics(from?: string, to?: string, snapshotDate?: string): Promise<ManufacturingAnalytics>;
    getProductionMaterialConsumptionReconciliation(from?: string, to?: string, limit?: number): Promise<MaterialConsumptionReconciliation>;
    getMaterialRequirementsPlan(): Promise<MrpResponse>;
    createProductionPlansFromMRP(productIds?: string[]): Promise<{ message: string; count: number; plans: MrpCreatedPlan[] }>;
    getComplaints(status?: string, type?: string, search?: string, page?: number, limit?: number): Promise<Complaint[] | { items: Complaint[]; total: number; page: number; limit: number; totalPages: number }>;
    createComplaint(data: Partial<Complaint>): Promise<Complaint>;
    updateComplaint(id: string, data: Partial<Complaint>): Promise<Complaint>;
    deleteComplaint(id: string): Promise<boolean>;
    getSamples(status?: string, search?: string, page?: number, limit?: number): Promise<Sample[] | { items: Sample[]; total: number; page: number; limit: number; totalPages: number }>;
    createSample(data: Partial<Sample>): Promise<Sample>;
    updateSample(id: string, data: Partial<Sample>): Promise<Sample>;
    deleteSample(id: string): Promise<boolean>;
    submitLabelReconciliation(batchId: string, items: unknown[]): Promise<PackagingReconciliationResult>;
    getLabelReconciliationReport(batchId: string): Promise<PackagingReconciliationReport>;
    getJobWorkSummary(): Promise<JobWorkSummary>;
    dispatchJobWork(batchId: string, payload: JobWorkDispatchInput): Promise<JobWorkDispatchResult>;
    receiveJobWork(batchId: string, payload: JobWorkReceiveInput): Promise<JobWorkReceiveResult>;
    submitBmrDualEsign(batchId: string, stageIndex: number, payload: BmrDualEsignInput): Promise<BmrDualEsignResult>;
    getBatchComplaintClusters(): Promise<BatchComplaintCluster[]>;
    getFirmOperators(): Promise<FirmOperator[]>;
    getInternalAudits(status?: string): Promise<InternalAudit[]>;
    createInternalAudit(data: { manufacturingUnitId: string; scheduledDate: string; scope?: string }): Promise<InternalAudit>;
    updateInternalAudit(id: string, data: { status?: 'in_progress' | 'completed'; completedDate?: string; findings?: InternalAudit['findings'] }): Promise<InternalAudit>;
    getTrainingRecords(): Promise<TrainingRecord[]>;
    verifyTrainingRecord(id: string, data: { status: 'verified' | 'rejected'; notes?: string }): Promise<TrainingRecord>;
    createTrainingRecord(data: { userId: string; topic: string; trainedOn: string; validUntil: string; certificateRef: string }): Promise<TrainingRecord>;
    correctReleasedBatch(id: string, data: { reason: string; updates: { qcNotes?: string; notes?: string } }): Promise<{ message: string; batch: Record<string, unknown> }>;
  }
}

export const manufacturingMethods = {
  getManufacturingUnits,
  createManufacturingUnit,
  updateManufacturingUnit,
  deleteManufacturingUnit,
  getRawMaterials,
  getRawMaterialExpiryAlerts,
  createRawMaterial,
  updateRawMaterial,
  deleteRawMaterial,
  getRawMaterialEntries,
  inwardRawMaterial,
  deleteRawMaterialEntry,
  adjustRawMaterialStock,
  getBOMs,
  getBOMForProduct,
  configureBOM,
  deleteBOM,
  getBatchProductions,
  startBatchProduction,
  getMaterialDispensings,
  createMaterialDispensing,
  verifyMaterialDispensing,
  advanceStage,
  verifyBatchStage,
  completeBatchProduction,
  recordBatchQcTests,
  approveBatchQcDisposition,
  releaseBatchProduction,
  cancelBatchProduction,
  getBatchGenealogy,
  getRawMaterialGenealogy,
  searchGenealogy,
  traceBatch,
  getBatchLifecycleCockpit,
  getBMRReport,
  getDrugLicences,
  createDrugLicence,
  updateDrugLicence,
  getQualitySpecifications,
  createQualitySpecification,
  approveQualitySpecification,
  getManufacturingEquipment,
  createManufacturingEquipment,
  calibrateEquipment,
  getManufacturingDeviations,
  resolveManufacturingDeviation,
  verifyManufacturingDeviationClosure,
  getStabilityStudies,
  getRecalls,
  getVendorQualifications,
  getBatchCoA,
  getPharmacopoeia,
  searchPharmacopoeia,
  importPharmacopoeiaToRawMaterials,
  getUnverifiedPharmacopoeia,
  verifyPharmacopoeia,
  issueSampleToDoctor,
  getDoctorSampleROI,
  getMRSampleROI,
  getTourPlanSuggestions,
  getManufacturingAnalytics,
  getProductionMaterialConsumptionReconciliation,
  getMaterialRequirementsPlan,
  createProductionPlansFromMRP,
  getComplaints,
  createComplaint,
  updateComplaint,
  deleteComplaint,
  getSamples,
  createSample,
  updateSample,
  deleteSample,
  submitLabelReconciliation,
  getLabelReconciliationReport,
  getJobWorkSummary,
  dispatchJobWork,
  receiveJobWork,
  submitBmrDualEsign,
  getBatchComplaintClusters,
  getFirmOperators,
  getInternalAudits,
  createInternalAudit,
  updateInternalAudit,
  getTrainingRecords,
  verifyTrainingRecord,
  createTrainingRecord,
  correctReleasedBatch,
  getPackSerialisation,
  generatePackSerialisation,
  revokePackSerial,
};
