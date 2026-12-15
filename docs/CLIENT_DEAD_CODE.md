# Client dead code

`utils/`, `components/` and the feature folders carry exports that nothing calls.
This file is the inventory, so the next person does not have to rediscover it, and
so nobody deletes something that only *looks* dead.

Method: every `export const|function|class|enum` in `app/`, `features/`,
`screens/`, `components/`, `utils/`, `constants/` and `hooks/`, counted against
every other `.ts`, `.tsx`, `.cjs` and `.js` in the package including `tests/` and
`scripts/`. A name with zero references outside its own file is listed. Types are
excluded: a `*Props` or `*Tone` type is a documentation surface even when no file
imports it.

## Removed

`utils/webStyles.ts` (`webFieldStyle`). Nothing imported it, and it set
`outline: 'none'` on a text field — exactly the suppression that `no-outline-none`
forbids, sitting in a module outside the rule's scan roots. Deleting it removes the
trap rather than grandfathering it.

## Uncalled API client methods (59)

Each is a pass-through on `ApiClient`. They are safe to delete; keeping them means
the client claims endpoints the app does not use. Delete in one pass per domain
file, then `npm run typecheck`.

| Module | Export |
|---|---|
| `utils/api/domains/crm.ts` | `createTask` |
| `utils/api/domains/crm.ts` | `deleteTask` |
| `utils/api/domains/crm.ts` | `getContact` |
| `utils/api/domains/crm.ts` | `getCustomer` |
| `utils/api/domains/crm.ts` | `getLeads` |
| `utils/api/domains/crm.ts` | `getProduct` |
| `utils/api/domains/crm.ts` | `getTasks` |
| `utils/api/domains/crm.ts` | `getVendor` |
| `utils/api/domains/crm.ts` | `toggleTask` |
| `utils/api/domains/crm.ts` | `uploadProductImage` |
| `utils/api/domains/fieldforce.ts` | `deleteMrExpense` |
| `utils/api/domains/fieldforce.ts` | `deleteMrVisit` |
| `utils/api/domains/fieldforce.ts` | `getAllMrExpenses` |
| `utils/api/domains/fieldforce.ts` | `getAllMrVisits` |
| `utils/api/domains/fieldforce.ts` | `getCampaign` |
| `utils/api/domains/fieldforce.ts` | `getDoctorRxAnalytics` |
| `utils/api/domains/fieldforce.ts` | `getMR` |
| `utils/api/domains/fieldforce.ts` | `getMrSalesPerformance` |
| `utils/api/domains/fieldforce.ts` | `getMrSampleStock` |
| `utils/api/domains/fieldforce.ts` | `issueMrSampleStock` |
| `utils/api/domains/fieldforce.ts` | `updateMrAssignment` |
| `utils/api/domains/fieldforce.ts` | `updateMrVisit` |
| `utils/api/domains/finance.ts` | `deletePayment` |
| `utils/api/domains/inventory.ts` | `approveStockTransfer` |
| `utils/api/domains/inventory.ts` | `createInventoryEntry` |
| `utils/api/domains/inventory.ts` | `getStockMovement` |
| `utils/api/domains/inventory.ts` | `rejectStockTransfer` |
| `utils/api/domains/manufacturing.ts` | `approveQualitySpecification` |
| `utils/api/domains/manufacturing.ts` | `createQualitySpecification` |
| `utils/api/domains/manufacturing.ts` | `deleteBOM` |
| `utils/api/domains/manufacturing.ts` | `deleteManufacturingUnit` |
| `utils/api/domains/manufacturing.ts` | `dispatchJobWork` |
| `utils/api/domains/manufacturing.ts` | `getBatchComplaintClusters` |
| `utils/api/domains/manufacturing.ts` | `getBatchGenealogy` |
| `utils/api/domains/manufacturing.ts` | `getJobWorkSummary` |
| `utils/api/domains/manufacturing.ts` | `getLabelReconciliationReport` |
| `utils/api/domains/manufacturing.ts` | `getMRSampleROI` |
| `utils/api/domains/manufacturing.ts` | `getRawMaterialGenealogy` |
| `utils/api/domains/manufacturing.ts` | `getTourPlanSuggestions` |
| `utils/api/domains/manufacturing.ts` | `inwardRawMaterial` |
| `utils/api/domains/manufacturing.ts` | `issueSampleToDoctor` |
| `utils/api/domains/manufacturing.ts` | `lookupHerbDetails` |
| `utils/api/domains/manufacturing.ts` | `receiveJobWork` |
| `utils/api/domains/manufacturing.ts` | `searchGenealogy` |
| `utils/api/domains/manufacturing.ts` | `submitBmrDualEsign` |
| `utils/api/domains/manufacturing.ts` | `submitLabelReconciliation` |
| `utils/api/domains/purchasing.ts` | `createSaleInvoice` |
| `utils/api/domains/purchasing.ts` | `updateInvoice` |
| `utils/api/domains/sales.ts` | `convertChallanToInvoice` |
| `utils/api/domains/sales.ts` | `createChallan` |
| `utils/api/domains/sales.ts` | `deleteChallan` |
| `utils/api/domains/sales.ts` | `finalizeChallan` |
| `utils/api/domains/sales.ts` | `getChallan` |
| `utils/api/domains/sales.ts` | `getQuotation` |
| `utils/api/domains/sales.ts` | `getTradeDiscountMatrix` |
| `utils/api/domains/sales.ts` | `reverseChallan` |
| `utils/api/domains/sales.ts` | `updateChallan` |
| `utils/api/domains/sales.ts` | `updateTradeDiscountMatrix` |
| `utils/api/domains/session.ts` | `adminDisableMfa` |

## Other uncalled exports (17)

These need a judgement per row: a token nobody reads (`FontWeights`), a helper
superseded by another (`normalizeIfsc`, `normalizePath`), or a constant kept for a
future screen (`MOBILE_TAB_CONFIG`, `GATEWAY_CLEARING_ACCOUNTS`).

| Module | Export |
|---|---|
| `components/WorkspacePrimitives.tsx` | `selectedIcon` |
| `constants/theme.ts` | `FontWeights` |
| `features/manufacturing/manufacturingStyles.ts` | `webSelectStyle` |
| `features/payments/PaymentModals.tsx` | `GATEWAY_CLEARING_ACCOUNTS` |
| `features/products/productFormPayload.ts` | `jobWorkerIdOf` |
| `features/products/productFormPayload.ts` | `materialIdOf` |
| `features/profile/useProfileAccount.ts` | `passwordStrength` |
| `features/shell/MobileTabBar.tsx` | `MOBILE_TAB_CONFIG` |
| `utils/invoiceMath.ts` | `CHARGE_GST_RATE` |
| `utils/invoiceMath.ts` | `GST_MODES` |
| `utils/invoiceMath.ts` | `emptyTotals` |
| `utils/lookup.ts` | `normalizeIfsc` |
| `utils/offlineQueue.ts` | `OFFLINE_QUEUE_KEY` |
| `utils/offlineQueue.ts` | `createDefaultQueueStorage` |
| `utils/printHtmlSecurity.ts` | `PRINT_CSP_META` |
| `utils/useOfflineWrites.ts` | `sendQueuedWrite` |
| `utils/workspaceProfile.ts` | `normalizePath` |

## Looks dead, is not

Checked by hand, because a name-based scan gets these wrong:

| Path | Why it is live |
|---|---|
| `app/**/*.tsx`, `app/**/_layout.tsx` | Expo Router imports routes by file path; no `import` statement names them. |
| `screens/integrated/RouteScreen_*.tsx` | Loaded with `import()` inside `React.lazy`, not `from`. |
| `features/dashboard/*AnalyticsTab.tsx` | Same lazy `import()` pattern, from `app/index.tsx`. |
| `features/quotations/printQuotation.ts` | `void import('../printQuotation')` in `QuotationDetailModal`. |
| `utils/api/registry.ts` | Side-effect import: `import './api/registry'`. |
| `constants/fontAssets.web.ts`, `utils/logo.web.ts` | Platform extensions resolved by Metro, imported as `./fontAssets` and `./logo`. |
| `utils/vectorIcons.ts` | Pinned by `tests/vectorIconResolver.test.cjs` and the Metro config. |
| `utils/string.ts` | No caller in the app, but `tests/string.test.cjs` and `scripts/test-frontend.cjs` name it. Delete the three together or not at all. |
