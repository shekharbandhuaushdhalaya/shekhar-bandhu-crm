# Phase 2 — Operational Acceptance Checklist

Status: engineering implementation is on `project/production-readiness`; business-owner and real-device acceptance are pending. This checklist is the exit evidence to complete before Phase 2 is declared operationally closed.

## 1. Customer 360 and financial source navigation

- [ ] Open a customer and follow a sales-order timeline item. Confirm the Orders tab focuses the same order and does not create a challan or alter fulfilment state.
- [ ] Follow a challan event. Confirm the exact challan is loaded and highlighted.
- [ ] Follow a dispatch event. Confirm the exact dispatch is found by dispatch number and highlighted.
- [ ] Follow a sales-return event. Confirm the exact return is loaded and highlighted.
- [ ] Follow an invoice event. Confirm the invoice list search resolves the same invoice number.
- [ ] Follow a payment event. Confirm the payment details modal shows the exact payment ID and the ledger remains unchanged.
- [ ] Follow a credit/debit-note event. Confirm the exact note is loaded and highlighted.

## 2. Supplier 360 and procurement/financial navigation

- [ ] Follow PO, GRN and supplier-return events to their authoritative source records.
- [ ] Follow a supplier purchase-invoice event and confirm the exact invoice number is found.
- [ ] Follow a supplier payment event and confirm the exact payment details are shown.
- [ ] Follow a supplier credit/debit-note event and confirm the exact note is shown.

## 3. MR My Day and collection attribution

- [ ] Sign in as an MR and confirm planned visits, completed visits, follow-ups, pending orders and collection commitments are distinct.
- [ ] Confirm a collection promise is never displayed as a posted receipt.
- [ ] Confirm posted receipts are attributed only to active assignments that resolve to actual Customer records: approved assigned Doctors with explicit Doctor-to-Customer links, or directly assigned chemist/stockist/institution/distributor IDs that resolve to Customer records.
- [ ] Confirm a receipt opens the exact payment details record.
- [ ] Sign in as a user without `payment:view`. Confirm posted receipts are not queried or displayed.
- [ ] Sign in without cash access. Confirm cash receipts are excluded and direct cash-payment lookup returns not found.
- [ ] Confirm no attribution is inferred from customer names, phone numbers or payment promises.

## 4. Approval Centre, inventory and tenant boundaries

- [ ] Confirm approval counts match the signed-in user's permitted queues and the active firm only.
- [ ] Confirm a user without permission to a queue does not see its count or open its records.
- [ ] Confirm stock movement history is restricted to the active firm and selected item/location.
- [ ] Repeat source-navigation checks with two separate test firms and verify that one firm cannot resolve another firm's payment, note, order, challan, dispatch, return or inventory records.

## 5. Responsive and role-specific acceptance

Test on a desktop browser and at least one supported mobile device:

- [ ] Admin / business authority: Approval Centre, customer/supplier timelines and audit details.
- [ ] Finance authority: exact payment, invoice, credit/debit-note and cash-access controls.
- [ ] MR: My Day, commitments, posted receipts and exact receipt navigation.
- [ ] MR superior (zonal/regional or delegated manager): assigned MR visibility and permitted approval/oversight actions.
- [ ] Confirm no horizontal overflow, clipped modals, inaccessible touch targets or hidden primary actions at supported screen sizes.

## 6. Exit evidence

Record the tester, role, firm/test dataset, device/browser, date, pass/fail and defect link for every failed item. Phase 2 can be marked operationally complete only when:
1. required CI checks pass on the final branch head (the existing dependency-audit failure must be resolved through a separately approved dependency change; dependency changes are intentionally out of scope for this branch);
2. CodeQL and secret scanning pass;
3. all mandatory role/device scenarios above are signed off; and
4. any cross-tenant, permission, cash-visibility or financial-source mismatch is fixed and retested.

No production customer data should be used for acceptance unless the organization's data-handling policy explicitly permits it.
