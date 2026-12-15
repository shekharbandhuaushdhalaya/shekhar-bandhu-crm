import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import unusedImports from 'eslint-plugin-unused-imports';

const globals = {
  console: 'readonly', window: 'readonly', document: 'readonly', fetch: 'readonly',
  setTimeout: 'readonly', clearTimeout: 'readonly', setInterval: 'readonly', clearInterval: 'readonly',
  URL: 'readonly', URLSearchParams: 'readonly', FormData: 'readonly', Blob: 'readonly', File: 'readonly',
  alert: 'readonly', localStorage: 'readonly', navigator: 'readonly', requestAnimationFrame: 'readonly',
  process: 'readonly', __DEV__: 'readonly',
};

// The react-hooks/set-state-in-effect migration queue.
//
// eslint-plugin-react-hooks 7 turns on the React Compiler rules. The other fourteen
// are enforced everywhere, with no exceptions. This one is different: every entry
// below is an effect that synchronously calls a setter, and each one needs a small
// behaviour change rather than a lint fix - a form that resets on open becomes a
// keyed body with lazy initial state, a loader that sets `loading` on mount starts
// with `loading: true`. Those are per-screen changes and each needs a look at the
// screen, so they are queued rather than swept.
//
// The list is enforced as a ratchet by scripts/check-hooks-queue.cjs: it may shrink
// but never grow, and an entry that no longer needs the exemption fails the build.
// See docs/REACT_COMPILER_LINT.md for the recipe for each family.
const setStateInEffectQueue = [
  'app/ageing/index.tsx',
  'app/approval-centre/index.tsx',
  'app/contacts/index.tsx',
  'app/factory/batch/\\[id\\].tsx',  // brackets are a glob character class; escaped
  'app/factory/index.tsx',
  'app/index.tsx',
  'app/leads/index.tsx',
  'app/pack-serialisation/index.tsx',
  'app/parties/customers.tsx',
  'app/parties/vendors.tsx',
  'app/pipeline/index.tsx',
  'app/pricing/index.tsx',
  'app/products/index.tsx',
  'app/purchase-orders/index.tsx',
  'app/purchase-requisitions/index.tsx',
  'app/queries/index.tsx',
  'app/quotations/index.tsx',
  'app/sales-returns/index.tsx',
  'components/GlobalSearchModal.tsx',
  'components/WorkspaceProfilePanel.tsx',
  'components/dashboard/DashboardFinancialWidgets.tsx',
  'features/ageing/BillMatchingModal.tsx',
  'features/campaigns/useCampaignsWorkspace.tsx',
  'features/dashboard/FullMrAnalyticsTab.tsx',
  'features/doctors/useDoctorsWorkspace.tsx',
  'features/finance/creditNotes/CreateCreditNoteModal.tsx',
  'features/inventories/modals/AddStockModal.tsx',
  'features/inventories/modals/AddTransferModal.tsx',
  'features/inventories/modals/AddWarehouseModal.tsx',
  'features/inventories/modals/AdjustStockModal.tsx',
  'features/inventories/modals/EditInventoryCostModal.tsx',
  'features/inventories/modals/StockLedgerModal.tsx',
  'features/invoices/purchase/modals/useAddPurchaseInvoiceForm.tsx',
  'features/invoices/sale/modals/useAddSaleInvoiceForm.tsx',
  'features/manufacturing/modals/RawMaterialModal.tsx',
  'features/medicalreps/useMrWorkspace.tsx',
  'features/parties/customers/modals/AddEditCustomerModal.tsx',
  'features/parties/customers/modals/CustomerDetailModal.tsx',
  'features/parties/customers/modals/CustomerLedgerModal.tsx',
  'features/parties/vendors/modals/AddEditVendorModal.tsx',
  'features/parties/vendors/modals/VendorDetailModal.tsx',
  'features/parties/vendors/modals/VendorLedgerModal.tsx',
  'features/payments/PaymentModals.tsx',
  'features/products/modals/useProductForm.tsx',
  'features/profile/useProfileWorkspace.tsx',
  'features/quotations/modals/AddQuotationModal.tsx',
  'screens/integrated/RouteScreen_compliance.tsx',
  'screens/integrated/RouteScreen_credit-notes.tsx',
  'screens/integrated/RouteScreen_grn.tsx',
  'screens/integrated/RouteScreen_gst-returns.tsx',
  'screens/integrated/RouteScreen_incoming-qc.tsx',
  'screens/integrated/RouteScreen_inventories.tsx',
  'screens/integrated/RouteScreen_inventorydispatch.tsx',
  'screens/integrated/RouteScreen_orders.tsx',
  'screens/integrated/RouteScreen_payments.tsx',
  'screens/integrated/RouteScreen_rbac.tsx',
  'screens/integrated/RouteScreen_sales-workspace.tsx',
  'screens/integrated/RouteScreen_salescrm.tsx',
  'utils/permissions.ts',
  'utils/useOfflineWrites.ts',
];

export default tseslint.config(
  { ignores: ['dist/**', 'node_modules/**', '.expo/**', 'web-build/**', 'scripts/**', '**/*.js', '**/*.cjs', '**/*.mjs', 'tests/**', 'public/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks, 'unused-imports': unusedImports },
    languageOptions: { globals, parserOptions: { ecmaFeatures: { jsx: true } } },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'no-undef': 'off',
      'no-unused-vars': 'off',
      'unused-imports/no-unused-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true }],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-require-imports': 'off',
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-console': ['error', { allow: ['warn', 'error'] }],
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
  {
    files: setStateInEffectQueue,
    rules: { 'react-hooks/set-state-in-effect': 'off' },
  },
);
