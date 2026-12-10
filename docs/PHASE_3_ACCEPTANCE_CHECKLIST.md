# Phase 3 — Manufacturing and Quality Acceptance Checklist

Status: Phase 3 engineering and automated CI verification are complete on consolidated commit `0d7a53f9e0ab7d6ea75612a7bdb97ea2e99d5c1f`. The connected batch lifecycle cockpit is a read-only evidence view; it does not authorise production, QC approval or market release. Operational acceptance remains open until controlled staging, physical BMR/QR inspection and manufacturing/quality-owner sign-off are recorded.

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
## 8. Repository implementation and regression evidence (2026-12-09)

The following safeguards are implemented in the current branch. These entries describe code and test coverage; they are not claims that production UAT or statutory compliance has been completed.

- [x] Batch creation pins a formula/BOM snapshot and planned ingredient requirements; reservation logic includes tenant-scoped FEFO, stock-quality and reservation controls.
- [x] BMR pre-execution approval, ordered stage progression, documented skip reasons, independent operator/verifier identities and Chemist/QA dual signatures are enforced.
- [x] Stage completion records independently verified operator training and equipment calibration evidence; release rechecks current calibration evidence.
- [x] Material dispensing and finished-batch genealogy reconcile formula lines to exact stock-entry IDs, lots, quantities, stages and independent verification.
- [x] Product-specific effective QC specifications, mandatory tests, analyst identity, independent QA disposition and open-deviation/CAPA release gates are enforced.
- [x] Retention sample, packaging reconciliation and manufacturing/filling/packing line-clearance evidence are required before market release.
- [x] BMR QR issuance is tied to independent QC sign-off; public verification remains NOT_RELEASED until separate market release. Token hashes, tenant-scoped lookup, revocation, expiry and recall states are implemented.
- [x] The read-only lifecycle cockpit joins batch, BMR, QC/QA, dispensing, clearance, retention, deviation, recall, stock and permission-gated commercial evidence.
- [x] Challan, dispatch and invoice cockpit drilldowns each require their own view permission; manufacturing visibility alone does not expose customer or financial data.
- [x] Recall initiation now persists a permanent batch recall hold in the same transaction as inventory containment. Market release refuses any recall record/hold and rechecks recall, approved specification, line clearance, dispensing genealogy, packaging reconciliation, retention samples, equipment calibration and deviations inside its release transaction.
- [x] Regression coverage added for the recall/release concurrency boundary in server/__tests__/batchRecallReleaseRace.test.js; existing qualification, calibration, lifecycle cockpit, QR, genealogy and recall suites remain part of backend CI.

## 9. Operational exit evidence still required

- [ ] Execute the complete BOM-to-release lifecycle using controlled staging data and independently reconcile formula scaling, consumed lots, actual yield, waste and finished stock.
- [ ] Exercise a simultaneous recall and market-release attempt against a transactional staging database; prove the batch remains held regardless of commit order.
- [ ] Scan the same physical BMR QR from a second device before and after separate market release; capture the NOT_RELEASED and VERIFIED outcomes.
- [ ] Run expired, revoked, recalled, unknown-token and cross-firm public verification tests against the deployed staging URL.
- [ ] Rehearse mock recall customer notifications, physical dispatch recovery, held stock, returned quantity and outstanding quantity with a signed reconciliation.
- [ ] Complete role/tenant isolation and responsive desktop/mobile tests with named manufacturing, QC and QA testers.
- [x] Record required CI/security run IDs and final conclusions for consolidated commit `0d7a53f9e0ab7d6ea75612a7bdb97ea2e99d5c1f`; all six push/pull-request Project Quality, CodeQL and Dependency/Secret Security workflows passed. This completes the automated CI evidence item only; staging, physical QR/label inspection and owner sign-off remain open.
- [ ] Obtain manufacturing/quality-owner SOP approval and record physical BMR/QR label inspection.

## 10. Repository CI and dependency security status (2026-12-09)

- [x] On the last verified Phase 3 head `9c4ee611649e587997ab7b40cb2aba08e6ded9c2`, Project Quality passed and CodeQL passed with zero open alerts.
- [ ] Dependency/Secret Security did not pass: Gitleaks and the Admin frontend dependency audit passed, but the backend `npm audit --audit-level=high` failed with 21 findings (3 critical, 18 moderate).
- [ ] Backend audit findings include the MongoDB driver pulled by `mongodb-memory-server-core@11.4.0` and vulnerable transitive `glob`/`minimatch` versions in the Jest coverage dependency chain. Do not apply `npm audit fix --force` without validating major-version compatibility and the full Jest suite.
- [ ] The follow-on Phase 4 forecast code and test commits were pushed after that verified head; a fresh full CI/security run on the latest branch head is required before Phase 3 can be considered repository-verified.
- [ ] The dependency remediation must preserve the backend test runtime and must not suppress the audit or weaken the workflow's severity threshold.


## 11. Superseding CI verification update — 2026-12-09

The earlier dependency-audit failure recorded above was resolved before the production-readiness consolidation was merged. All three required workflows subsequently passed on merged baseline `a93cf564adc50487d884540478669467efab321e`: Project Quality run `48059478169`, CodeQL run `48059478069`, and Dependency/Secret Security run `48059478040`. This supersedes the earlier failing-audit status for that merged baseline. The remaining checkboxes above are physical/staging/owner acceptance gates and must still be completed; do not infer that they passed from CI.


## 12. Superseding consolidated-head CI verification — 2026-12-09

All six required GitHub Actions runs completed successfully on consolidated commit `0d7a53f9e0ab7d6ea75612a7bdb97ea2e99d5c1f`:

- [x] Project Quality — push run `48356652576` and pull-request run `48356651187` (backend ESLint/Jest, frontend typecheck/unit tests and web build).
- [x] CodeQL — push run `48356652491` and pull-request run `48356650834`.
- [x] Dependency and Secret Security — push run `48356652596` and pull-request run `48356650867` (backend/Admin dependency audits and Gitleaks).

This closes the automated CI gate for that exact commit. It does not mark Phase 3 operational acceptance or UAT complete. Controlled staging lifecycle rehearsal, transactional recall/release test, physical QR scans, mock-recall reconciliation, role/tenant/device testing, physical label inspection and manufacturing/quality-owner SOP approval remain unchecked. Software CI does not certify AYUSH/GMP/regulatory compliance.
