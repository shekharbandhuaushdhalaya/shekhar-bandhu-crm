# Batch QR traceability and BMR label

## Operator workflow

1. Complete the manufacturing record and all required finished-product QC tests against the approved product specification.
2. An authorized independent QA reviewer approves the QC disposition. The QC analyst cannot approve their own test results.
3. An authorized independent releaser completes the separate market-release action after the release gates pass.
4. The system issues the batch QR after market release. Opening or reprinting the BMR retries deterministic issuance if the initial QR rendering was unavailable.
5. The generated QR and label are embedded in the system-generated BMR for print/export. The label includes the batch number and tells the consumer to scan for medicine identity, batch dates and current release status.
6. A consumer scans the QR and reaches `/verify/batch/:token`, which displays the approved consumer-facing medicine details, batch number, manufacturing/expiry dates, and manufacturer information.
7. An authorized QA releaser can revoke an issued QR with a substantive reason. A revoked QR remains identifiable but the public verification result is `REVOKED`; it cannot be reissued for that batch.

## Release and safety gates

- QR issuance requires a completed batch, approved QC disposition, QC approver identity and timestamp, and separate market-release identity and timestamp.
- Expired or revoked batches are not eligible for a new QR.
- The token is a deterministic HMAC scoped to firm and batch. Only its SHA-256 hash is stored in the batch record; the raw token is embedded in the QR URL.
- The public route is mounted behind public-tenant resolution and looks up the token hash within that tenant context.
- The public response is an explicit consumer-facing allowlist. It does not expose internal BMR, raw-material supplier/lot genealogy, internal QC evidence, costs, inventory balances, signatures, staff IDs or tenant configuration.
- Public verification is non-cacheable. Recall, expiry and revocation states override the positive verified state.
- The QR verifies the manufacturer's batch record; it does not authenticate an individual serialized pack or replace statutory product labelling/certification.

## Repository implementation

- Token and QR generation: `server/services/batchVerificationQr.js`
- Release-time issuance and BMR response: `server/routes/manufacturing/batchProductions.js`
- Stored hash, issue/scan/revocation evidence: `server/models/BatchProduction.js`
- Public allowlisted lookup: `server/routes/public/batchVerification.js`
- Public scan screen: `admin-crm/components/PublicBatchVerificationScreen.tsx`
- BMR printable label: `admin-crm/app/manufacturing/modals/BMRReportModal.tsx`

## Required deployed acceptance test

Use a non-saleable test batch in staging. Confirm no QR before independent market release; after release, print the BMR and scan the label from another device/browser. Verify the displayed details against the approved product and batch record. Test expired, recalled and revoked outcomes, and confirm a second tenant cannot resolve the token. Capture screenshots, batch/test IDs, app SHA and tester sign-off in the UAT record.
