# MR Enterprise Operating Model

## 1. Reporting structure

The hierarchy is a configurable organisation tree, not a fixed list of role names. A typical Indian pharma / AYUSH field-sales organisation can use:

1. Medical Representative (MR) — owns daily call execution and an assigned doctor / account book.
2. Territory or Area Manager (TLM/AM) — coaches a group of MRs and owns territory coverage.
3. Regional Sales Manager (RSM) — owns several territories and regional targets.
4. Zonal Sales Manager (ZSM) — owns multiple regions and regional resource allocation.
5. National Sales Manager (NSM) — owns national execution, target allocation and policy adherence.
6. Business Unit / Sales Director — owns portfolio strategy and national commercial performance.
7. Administrator / System Owner — configures hierarchy seats, permissions, tenant boundaries and policy.

The organisation can insert or rename levels (for example Cluster Manager, State Manager, General Manager) using the hierarchy seat's title, level key and numeric order. The parent link defines actual authority; a title alone never grants access. Level order must increase from a subordinate to each successive superior.

## 2. Doctor / HCP onboarding lifecycle

1. MR searches the HCP directory before creating a nomination.
2. MR submits identity, clinic, specialty, contact and territory details. The proposed Doctor record remains inactive and is excluded from normal field call lists until approved.
3. Duplicate screening checks phone, email and name. A possible match must be resolved by the assigned approver with comments.
4. The request moves to the immediate configured superior, then up the reporting chain. Each step records actor, role title, timestamp and comments; the configured 48-hour SLA is shown as overdue when elapsed.
5. The approver may approve, return for correction or reject. A returned request can be corrected and resubmitted by its originating MR. Peer delegation is limited to an active peer at the same hierarchy level.
6. The final approval activates the Doctor record and creates/links a non-financial Doctor/HCP directory profile. Administrator override is recorded as an explicit override event.
7. Territory/doctor-book changes are separately authorised and audited; they do not rewrite historical visits, sample issues or ownership evidence.

**Operational policy recommendation:** use a two-person review for high-value / high-influence HCPs, require clinic verification for new accounts, and define a conflict-of-interest declaration for approvers. These are policy recommendations and require business/legal approval before being treated as enforced system controls.

## 3. Territory and doctor-book governance

A superior or administrator can change the MR's territory, reporting line and selected doctor assignments. The change requires a reason and records old/new territory, reporting line, actor, timestamp and affected doctors. A territory change updates the area on the MR's currently assigned doctors. A doctor moved to another MR receives a new assignment-history event; an unassigned doctor receives a corresponding release event.

The legacy bulk-assignment endpoint is also guarded: it requires superior-level access, a reason, active approved Doctor records and rejects moving a doctor already owned by another MR. Cross-MR moves must use the explicit transfer workflow. Ordinary MR profile edits cannot change territory or reporting line.

**Recommended operating controls:**
- Freeze the doctor book during month-end target closure except for approved emergency transfers.
- Use effective dates for planned territory splits and maintain a transfer register.
- Keep old MR visits, sample acknowledgements, expenses and incentives attributed to the original owner.
- Preserve manager visibility of inactive-MR portfolios so a superior can reconcile and transfer doctors, open follow-ups and sample custody after leave, exit or deactivation.
- Require the receiving MR to acknowledge a transferred book and review open follow-ups, samples and outstanding commitments.
- Run a monthly exception report for doctors with no owner, duplicate ownership, inactive MRs with active doctors, and doctors outside the MR's territory.

## 4. Customer directory: three mutually distinct relationship types

| Segment | What it represents | Commercial / operational treatment |
|---|---|---|
| **B2C — Individual** | A consumer or patient buying for personal use | Retail/cash or consumer invoice, delivery details, consent and loyalty/service history; no trade credit by default |
| **B2B — Business account** | A legal or commercial trading / institutional account | GSTIN where applicable, drug licence where applicable, trade category, price list, credit limit, payment terms, territory owner, invoices, returns, ageing and collection risk |
| **Doctor / HCP** | A healthcare professional engaged by the field force | Specialty, clinic, professional details, MR owner, visit cadence, scientific engagement, approved sample history and onboarding approval; not a debtor by default |

A doctor and their clinic are not automatically the same financial counterparty. If a clinic, hospital or doctor-owned pharmacy purchases products, create a separate B2B billing account and link it to the HCP profile. The HCP profile remains the engagement master; the B2B account remains the invoice, GST, credit and receivable master. This avoids mixing prescriptions, samples and professional interactions with financial ledgers.

B2B subtypes should distinguish distributor, super stockist, wholesaler, stockist, retailer, pharmacy, hospital, clinic and institution. A clinic can therefore exist as a B2B account and have one or more linked HCP profiles.

## 5. MNC-grade controls and management cadence

### Daily — MR
- Approved route / journey plan, geotagged attendance where legally permitted, doctor call objective and outcome.
- Capture products discussed, scientific material version, samples by batch/quantity, recipient acknowledgement and follow-up date.
- Record order interest separately from confirmed orders and invoiced sales.
- Submit daily call report and expenses with receipts.

### Weekly — Area / Territory Manager
- Review planned vs actual calls, productive calls, new HCP nominations, overdue follow-ups, territory coverage and sample reconciliation.
- Coach low-coverage MRs and approve only justified route/expense exceptions.
- Review duplicate HCP and unassigned-account exceptions.

### Monthly — Regional / Zonal leadership
- Review target vs net invoiced sales, new-account activation, doctor segmentation, call frequency, sample ROI (only where cost evidence is complete), returns, credit exposure and expense variance.
- Approve territory realignment with effective dates and a handover plan.
- Review approval SLA, returned/rejected nominations and policy exceptions.

### Quarterly — National / Business Unit leadership
- Review territory potential, headcount capacity, portfolio mix, market coverage, HCP engagement quality and channel performance.
- Rebalance territories and targets using documented assumptions.
- Review training, compliance, adverse-event escalation and promotional-material controls.

## 6. Recommended KPIs

- **Coverage:** active approved HCPs visited / active approved HCPs assigned.
- **Call compliance:** completed calls / planned calls, excluding approved leave and documented closures.
- **Productive call rate:** calls with a verified next action or business outcome / completed calls.
- **New HCP activation:** approved and first-visited HCPs, not merely submitted nominations.
- **Follow-up discipline:** due follow-ups completed on time.
- **Sample accountability:** issued = acknowledged + returned + quarantined/disposed, reconciled by batch.
- **Commercial performance:** finalized net invoiced sales less credit notes, not draft orders or quotations.
- **Territory health:** sales per active account, coverage gaps, dormant accounts and overdue receivables for B2B.
- **Governance:** approval SLA, duplicate rate, transfer exceptions and audit completeness.

Targets and incentive formulas must be configured and approved by the business. Do not infer commission, sample cost, ROI or net sales from incomplete source data.

## 7. Release and compliance boundaries

The repository implements hierarchy configuration, approval routing, doctor-book transfer history, customer segmentation and core MR operational controls. It does not by itself prove that the organisation has configured real users, territory limits, approval policies, training, or staging workflows.

Before production rollout, validate:
- MongoDB replica-set transaction support and rollback behavior.
- Firm membership and role/permission mapping for every hierarchy level.
- Actual approval matrix, SLA escalation recipients and delegation policy.
- Doctor/clinic duplicate-resolution SOP and professional verification.
- Territory transfer handover and receiving-MR acknowledgement.
- Consent, location-data retention, scientific-promotion rules and adverse-event escalation.
- UAT with real MRs, managers, finance, compliance and customer-service users.

Automated reminders/escalations, HR/CRM master-data synchronisation, ERP territory planning and adverse-event integrations should be treated as separate delivery items until implemented and tested.


## 8. Further MNC extensions (planned, not yet implemented)

These are useful next increments, but must not be mistaken for shipped controls:

- **HRIS and identity lifecycle:** joiner/mover/leaver synchronisation, SSO, MFA policy by role, temporary acting-manager assignments and automatic access revocation.
- **Territory capacity planning:** headcount and workload modelling, territory potential, travel burden, vacancy cover, effective-dated target allocation and a receiving-MR handover checklist.
- **HCP compliance workspace:** verified professional credentials, consent and contact preferences, approved scientific-material version tracking, interaction-frequency controls, conflict-of-interest declarations and auditable adverse-event escalation.
- **Channel partner governance:** distributor/retailer onboarding checks, drug-licence expiry alerts, credit review, collection promises, returns and dispute workflows.
- **Training and certification:** role-based product, quality, promotion and data-privacy training with expiry reminders and competency evidence.
- **Enterprise integrations:** ERP order/invoice/collection sync, HRIS, approved content library and pharmacovigilance system integration with reconciliation and retry queues.

Each extension needs an owner, policy approval, data-retention design, access model and staging UAT before being marked complete.
