# Phase 3 — Manufacturing and Quality Acceptance Checklist

Status: Phase 3 engineering has started on `project/production-readiness`. The connected batch lifecycle cockpit is a read-only evidence view; it does not authorise production, QC approval or market release. Complete this checklist with controlled test data before operational sign-off.

## 1. Product formula and production planning

- [ ] Confirm the selected product has an approved, effective BOM/formula version and that the batch pins an immutable snapshot.
- [ ] Change the current BOM after batch creation; verify the historical batch snapshot and planned material requirements do not change.
- [ ] Verify unit conversion, formulation basis, batch scaling and multi-size yield split calculations against independently checked examples.
- [ ] Test shortage, expired/rejected raw-material lot, unapproved raw-material QC, reservation conflict, cancellation and reservation release.
- [ ] Confirm FEFO selection and that no other firm’s stock or reservation can be selected.

## 2. BMR and shop-floor execution

- [ ] Confirm pre-execution BMR approval is recorded before stage execution.
- [ ] Complete each mandatory stage in order; attempt to skip a stage and confirm a documented reason and independent verification are required.
- [ ] Confirm operator identity, verified training record, equipment identity and current calibration evidence are recorded.
- [ ] Confirm every required stage has separate operator/verifier evidence and Chemist/QA dual signatures.
- [ ] Test concurrent stage updates and retry after a lost response; no duplicate material consumption or stage transition may occur.
- [ ] Verify material dispensing references the exact raw-material stock entry, lot, quantity, stage and independent verifier.
- [ ] Reconcile actual yield, process loss, waste, packaging issuance, damaged/returned labels and unaccounted quantities.

## 3. QC, QA and market release

- [ ] Approve an effective-dated product-specific quality specification with mandatory tests and methods.
- [ ] Record every mandatory QC test with result, analyst and timestamp; test missing, failed, invalidated and retested results.
- [ ] Confirm failed tests create/retain a deviation and block approval/release until the controlled disposition is independently closed.
- [ ] Confirm the QC analyst cannot approve their own QC disposition or independently release the same batch.
- [ ] Confirm a separate QA reviewer cannot bypass BMR, line-clearance, calibration, dispensing, genealogy, retention-sample or open-CAPA gates.
- [ ] Confirm market release and finished-stock saleability are committed together; concurrent release attempts cannot release twice.
- [ ] Confirm the release decision rechecks mutable calibration and deviation evidence in its transaction.

## 4. BMR QR and public verification

- [ ] After independent QC disposition approval, open/reprint the BMR and confirm the same deterministic batch QR is rendered.
- [ ] Confirm only a token hash is persisted; raw verification tokens are not stored.
- [ ] Scan before market release: result must be `NOT_RELEASED`, not verified.
- [ ] Scan after independent market release: valid unexpired batch result must be `VERIFIED`.
- [ ] Test unknown token, missing/invalid expiry, expired batch, revoked QR, recalled batch and cross-firm token.
- [ ] Confirm consumer response exposes only approved product/manufacturer/batch fields; no supplier cost, internal notes, staff identity or private material data.
- [ ] Confirm QR reprint does not issue a new token, bypass revocation or mutate QC/release state.

## 5. Genealogy, dispatch and recall

- [ ] Trace every consumed raw-material lot and stock-entry ID forward to the finished batch.
- [ ] Trace the finished batch backward to the exact formula snapshot and consumed lots.
- [ ] Reconcile finished stock, production-transfer challan, sale challans, invoices, dispatch quantities and returns without double-counting linked documents.
- [ ] Initiate a recall using a substantive reason and authorised role; confirm remaining stock is held and public verification stops returning `VERIFIED`.
- [ ] Confirm affected customers and physical dispatches are separately traceable and duplicate invoice/challan quantities are not counted twice.
- [ ] Record notification, recovery and closure evidence; confirm recall closure does not silently restore market release.
- [ ] Run a mock recall and reconcile total affected, notified, recovered, held and outstanding quantities.

## 6. Quality systems

- [ ] Confirm deviations/CAPA link to the exact batch, stage or QC test and preserve investigation, corrective action, effectiveness and independent closure evidence.
- [ ] Confirm equipment calibration is current, independently verified and valid at the time of market release.
- [ ] Confirm training is valid for the operator and relevant manufacturing task at execution time.
- [ ] Confirm retention samples match batch/product, have positive quantity, custodian, storage location and a valid retention period.
- [ ] Confirm obsolete specifications, training records and equipment certificates cannot be silently substituted into historical batch evidence.

## 7. Tenant, role, failure and recovery tests

- [ ] Repeat batch, BMR, QC, CoA, QR, genealogy and recall lookups across two firms; cross-firm IDs/tokens must not disclose records.
- [ ] Verify manufacturing:view, edit, verify, QC approval, release, audit and recall permissions independently.
- [ ] Test duplicate requests, concurrent reviewers, transaction aborts, network loss and retry/reprint paths.
- [ ] Confirm the lifecycle cockpit is read-only, bounded and clearly labelled as an evidence snapshot; the release endpoint remains the sole release authority.
- [ ] Test desktop and supported mobile form factors for batch timeline, BMR, CoA, QR preview, genealogy and recall workflows.

## Exit evidence

Record tester, role, firm/test dataset, device/browser, date, pass/fail and defect link for each item. Phase 3 can be declared operationally complete only after the full batch lifecycle is rehearsed in staging, required CI/security workflows pass on the final branch head, manufacturing/quality owners approve the SOP and physical BMR/QR labels are inspected. Software tests do not certify AYUSH/GMP/regulatory compliance.
