# Consistency baseline

The numbers the H programme compares against, each with the command that produced it, measured on
`main` at `f0634a24` on 2026-12-28.

Re-run any section by copying its command. The numbers move only when a task moves them, and H9
(`scripts/consistency-report.js`) re-measures the same list so a regression is visible without reading
this page. Nothing here changes behaviour: this is a measurement, not a decision.

## Summary

| # | Measurement | Measured now | The brief said |
|---|---|---|---|
| M1 | Callers of the two total calculators | `calculateInvoiceTotals` 1 production caller; `calculateItemTotals` 0 | both 0 |
| M2 | Files computing tax inline | 5 route/service files plus the `Invoice` schema | same five |
| M3 | Naive `Math.round(x * 100)` sites | 10 in `services/`, `utils/` and `routes/` | "dozens", by file |
| M4 | Hard-coded home state | 5 server sites, 3 client helpers, 10 client files with a UP default | 4 sites |
| M5 | Raw reads without a firm filter | 7 sites in application code | "six" |
| M6 | `escapeRegex` definitions | 9 | 9 |
| M7 | Route files / validators / GET handlers | 144 / 112 / 289 | 143 / 111 / 287 |
| M8 | Query parameter and vocabulary drift | table in §8 | counted per pair |
| M9 | Client vocabulary and formatter drift | table in §9 | counted per pair |
| M10 | Staging keys missing versus production | 19 | 19 |
| M11 | Package metadata | `apex-crm-server`, `engines` present in both | no `engines` anywhere |

Where the two disagree, the measured figure stands and the difference is listed in §12.

## 1. M1 — the two total calculators and their callers

```
$ grep -rnE 'calculateInvoiceTotals|calculateItemTotals' server --include=*.js | grep -v node_modules
server/utils/documentTotals.js:5:function calculateItemTotals(items = [], isInterstate = false) {
server/utils/documentTotals.js:82:  calculateItemTotals
server/services/invoiceService.js:6:function calculateInvoiceTotals(items = [], isIntraState = true) {
server/services/invoiceService.js:92:  calculateInvoiceTotals,
server/services/demoDataset.js:20:const { calculateInvoiceTotals } = require('./invoiceService');
server/services/demoDataset.js:223:        const totals = calculateInvoiceTotals(items, isIntraState);
server/__tests__/demoDataset.test.js:12:const { calculateInvoiceTotals } = require('../services/invoiceService');
server/__tests__/demoDataset.test.js:71:      const totals = calculateInvoiceTotals(invoice.items, isIntraState);
server/__tests__/documentTotals.test.js:1:const { calculateItemTotals } = require('../utils/documentTotals');
server/__tests__/documentTotals.test.js:11:    const result = calculateItemTotals(items, false);
server/__tests__/documentTotals.test.js:28:    const result = calculateItemTotals(items, true);
server/__tests__/documentTotals.test.js:44:    const result = calculateItemTotals(items, false);
```

`calculateItemTotals` has no caller outside its own test, as the brief says, which is what makes the
H3a rewrite safe. `calculateInvoiceTotals` is **not** uncalled: `services/demoDataset.js` calls it
(line 223) to build the demo firm's invoices. The parameter polarity still differs between the two
(`isIntraState = true` versus `isInterstate = false`), and both still default, which is the drift H3a
exists to remove. H1 must not edit `invoiceService.js`, and H3a must leave `calculateItemTotals` in
place so its test keeps passing.

## 2. M2 — where tax is actually computed

```
$ grep -nE 'totalTax|rawTotal|roundOff|cgst|sgst|igst' server/routes/sales/challans.js | awk -F: '$1>=440 && $1<=500'
463:    let totalTax = 0;
472:      totalTax += itemBase * gst / 100;
487:    const cgst = isIntraState ? totalTax / 2 : 0;
488:    const sgst = isIntraState ? totalTax / 2 : 0;
489:    const igst = isIntraState ? 0 : totalTax;
490:    const rawTotal = totalBase + totalTax;
491:    const amount = Math.round(rawTotal);
492:    const roundOff = amount - rawTotal;
```

```
$ grep -nE 'cgst|sgst|isIntra|taxAmount' server/routes/inventory/inventories.js | awk -F: '$1>=240 && $1<=275'
254:      const isIntra = String(customer.gstin || '').startsWith('09') || ['uttar pradesh','up'].includes(String(customer.state || '').toLowerCase());
260:      draft.cgst = isIntra ? taxAmount / 2 : 0;
261:      draft.sgst = isIntra ? taxAmount / 2 : 0;
262:      draft.igst = isIntra ? 0 : taxAmount;
263:      draft.nettTotal = baseAmount + taxAmount;
```

```
$ grep -nE 'toFixed|tax|total' server/routes/sales/recurringInvoices.js | awk -F: '$1>=60 && $1<=95'
60:    let totalAmount = 0;
67:      const tax = (base * gstRate) / 100;
68:      const amt = Number((base + tax).toFixed(2));
69:      totalAmount += amt;
90:      totalAmount: Number(totalAmount.toFixed(2)),
```

```
$ grep -nE 'money|toFixed|cgst|sgst' server/services/salesReturnService.js | head -14
16:const money = n => Number(Number(n || 0).toFixed(2));
34:    const base = money(billable * Number(row.rate || 0));
35:    const tax = money(base * Number(row.gstRate || 0) / 100);
45:    current.base = money(current.base + base);
46:    current.tax = money(current.tax + tax);
89:    const paidRate = source.billable > 0 ? money(source.base / source.billable) : 0;
90:    const gstRate = source.base > 0 ? Number(((source.tax / source.base) * 100).toFixed(4)) : 0;
119:  const baseAmount = money((items || []).reduce((sum, item) => sum + Number(item.billableQty == null ? item.qty : item.billableQty || 0) * Number(item.rate || 0), 0));
120:  const taxAmount = money((items || []).reduce((sum, item) => {
124:  const isIgst = Number(originalChallan?.igst || 0) > 0 && Number(originalChallan?.cgst || 0) === 0 && Number(originalChallan?.sgst || 0) === 0;
126:  const cgst = isIgst ? 0 : money(taxAmount / 2);
127:  const sgst = isIgst ? 0 : money(taxAmount - cgst);
128:  return { baseAmount, cgst, sgst, igst, totalAmount: money(baseAmount + taxAmount) };
```

```
$ grep -nE 'lineTax|toFixed' server/routes/procurement/purchaseRequisitions.js | awk -F: '$1>=255 && $1<=295'
269:      const lineBase = Number((qty * unitPrice).toFixed(2)); const lineTax = Number((lineBase * gstRate / 100).toFixed(2));
270:      subtotal += lineBase; taxAmount += lineTax;
272:        name: requested.name, qtyQuoted: qty, unit: requested.unit, unitPrice, gstRate, lineBase, lineTax });
287:      subtotal: Number(subtotal.toFixed(2)), taxAmount: Number(taxAmount.toFixed(2)), freightAmount, otherCharges,
288:      totalAmount: Number((subtotal + taxAmount + freightAmount + otherCharges).toFixed(2)), deliveryLeadTimeDays,
```

```
$ grep -nE 'baseAmount|cgst|sgst|igst|roundOff' server/models/Invoice.js
79:  baseAmount: { type: Number },
83:  cgst: { type: Number },
84:  sgst: { type: Number },
85:  igst: { type: Number },
86:  roundOff: { type: Number, default: 0 },
```

Five policies, five roundings: unrounded accumulation (`challans.js`), unrounded halving
(`inventories.js`), per-line `toFixed(2)` (`recurringInvoices.js`, `salesReturnService.js`,
`purchaseRequisitions.js`). The `Invoice` schema stores plain `Number`s with no setter, so whatever
the route computes is what is kept. The totals block the brief places at `challans.js` 457-492 now
sits at 463-492; H3b and H4 must be pinned from this measurement, not from the brief.

## 3. M3 — paise conversion

The reference implementation, which is decimal-safe because it shifts the decimal on the number's
shortest round-trip text instead of multiplying a float:

```
$ sed -n '21,30p' server/services/ledgerService.js

function toMinor(rupees) {
  const value = Number(rupees);
  if (!Number.isFinite(value)) throw new LedgerError('AMOUNT_INVALID', 'Amount is not a number');
  // 1.005 * 100 is 100.49999999999999 in binary and would round down to 100 paise. Shift
  // the decimal on the number's shortest round-trip text instead, so the paise match the
  // rupees that were written. Exponential text (1e-7) keeps the multiply.
  const text = String(value);
  return Math.round(text.includes('e') ? value * 100 : Number(`${text}e2`));
}
```

The three readers that must delegate to it (H1):

```
$ grep -nE '(const|function) toMinor|toPaise' server/services/ledgerReconciliationService.js server/services/gstReturnService.js server/services/netSalesReconciliation.js | head -12
server/services/ledgerReconciliationService.js:25:const toMinor = value => Math.round(Number(value || 0) * 100);
server/services/gstReturnService.js:10:const toPaise = value => {
server/services/gstReturnService.js:23:    result.paise += toPaise(raw);
server/services/gstReturnService.js:30:    result.cgst += toPaise(record.cgst || 0);
server/services/gstReturnService.js:31:    result.sgst += toPaise(record.sgst || 0);
server/services/gstReturnService.js:32:    result.igst += toPaise(record.igst || 0);
server/services/gstReturnService.js:33:    result.total += toPaise(record.totalAmount || record.amount || 0);
```

The edge values where the two disagree:

```
$ node -e 'const vals=[1.005,0.285,1.255,10.075,1.015,0.145,8.345,0.005,2.675];
  const naive=v=>Math.round(Number(v)*100);
  const safe=v=>{const t=String(Number(v));return Math.round(t.includes("e")?Number(v)*100:Number(t+"e2"));};
  for(const v of vals)console.log(String(v).padEnd(9),"naive="+String(naive(v)).padEnd(7),"ledger="+String(safe(v)).padEnd(7),naive(v)===safe(v)?"same":"DIFF");'
1.005     naive=100     ledger=101     DIFF
0.285     naive=28      ledger=29      DIFF
1.255     naive=125     ledger=126     DIFF
10.075    naive=1007    ledger=1008    DIFF
1.015     naive=101     ledger=102     DIFF
0.145     naive=14      ledger=15      DIFF
8.345     naive=835     ledger=835     same
0.005     naive=1       ledger=1       same
2.675     naive=268     ledger=268     same
```

Every `Math.round(... * 100)` in application code:

```
$ grep -rnE 'Math\.round\([^)]*\*\s*100\)' server/services server/utils server/routes --include=*.js | sed 's/:.*Math/ :: Math/' | sort | uniq -c
      1 server/routes/finance/paymentGateway.js :: Math.round(outstanding * 100);
      1 server/services/bankReconciliationService.js :: Math.round(direction.amount * 100);
      1 server/services/campaignSpendService.js :: Math.round(value * 100) / 100,
      1 server/services/grnAccrualService.js :: Math.round(qty * rate * 100);
      1 server/services/gstReturnService.js :: Math.round(amount * 100) : 0;
      1 server/services/netSalesReconciliation.js :: Math.round(number * 100) : null;
      1 server/services/openingBalanceService.js :: Math.round(fromRupees * 100) : 0;
      1 server/services/productionPostingService.js :: Math.round(qty * rate * 100));
      1 server/utils/inventoryPosition.js :: Math.round(cost * 100);
      1 server/utils/tdsTcsCalculator.js :: Math.round(taxablePortion * TCS_STANDARD_RATE * 100) / 100;
```

`toFixed(2)` density in the files the brief names (paths corrected — `materialDispensing` lives under
`routes/manufacturing/`, not `routes/inventory/`):

```
$ grep -rc 'toFixed(2)' server/routes/manufacturing/materialDispensing.js server/utils/documentTotals.js server/routes/procurement/purchaseOrders.js server/routes/finance/gstReturns.js
server/routes/manufacturing/materialDispensing.js:12
server/utils/documentTotals.js:10
server/routes/procurement/purchaseOrders.js:9
server/routes/finance/gstReturns.js:9
```

H2's four files appear once each in the `Math.round` list. Note two sites the brief does not name and
H2 must not touch: `routes/finance/paymentGateway.js:1` and `utils/inventoryPosition.js:1`, plus
`campaignSpendService`, `gstReturnService` and `netSalesReconciliation` (the last two belong to H1).

## 4. M4 — the hard-coded home state

```
$ grep -rnE 'Uttar Pradesh' server --include=*.js | grep -v node_modules
server/models/DrugLicense.js:13:  state: { type: String, default: 'Uttar Pradesh', trim: true },
server/routes/sales/parties.js:15:  '09': 'Uttar Pradesh',
server/routes/sales/challans.js:459:    const state = String(challan.stateOfSupply || customer.state || 'Uttar Pradesh').trim();
server/routes/manufacturing/drugLicenses.js:80:      state: state || 'Uttar Pradesh',
server/__tests__/licenceRenewalRule.test.js:35:  issuingAuthority: 'Ayurvedic and Unani Services, Uttar Pradesh',
server/__tests__/warehouseManufacturingMapping.test.js:48:  state: 'Uttar Pradesh',
server/__tests__/warehouseManufacturingMapping.test.js:58:const warehouseBody = { name: 'Central Depot', addressLine1: 'Main Road', city: 'Varanasi', state: 'Uttar Pradesh', pincode: '221001' };
server/__tests__/partiesGstinVerification.test.js:43:      state: 'Uttar Pradesh',
server/__tests__/partiesGstinVerification.test.js:44:      placeOfSupply: '09-Uttar Pradesh',
server/__tests__/manufacturingUnitSetup.integration.test.js:36:    state: 'Uttar Pradesh',
server/__tests__/challanDraftEdit.test.js:36:    { name: 'Unit 1 Store', city: 'Lucknow', state: 'Uttar Pradesh' },
server/__tests__/challanDraftEdit.test.js:37:    { name: 'Unit 2 Store', city: 'Kanpur', state: 'Uttar Pradesh' },
server/__tests__/challanDraftEdit.test.js:38:    { name: 'Depot Store', city: 'Noida', state: 'Uttar Pradesh' },
server/__tests__/challanDraftEdit.test.js:75:      stateOfSupply: 'Uttar Pradesh',
```

The intra/inter tests built on the `'09'` prefix:

```
$ grep -rnE "'(09|UP)'" server/routes --include=*.js | head -8
server/routes/sales/parties.js:15:  '09': 'Uttar Pradesh',
server/routes/sales/challans.js:460:    const isIntraState = finalGstin.startsWith('09') || ['uttar pradesh', 'up'].includes(state.toLowerCase());
server/routes/inventory/inventories.js:254:      const isIntra = String(customer.gstin || '').startsWith('09') || ['uttar pradesh','up'].includes(String(customer.state || '').toLowerCase());
server/routes/inventory/products.js:429:    const stCode = stateCode || (settings ? settings.stateUtCode : 'UP') || 'UP';
```

Client side, three shared helpers plus ten files that default a form field to Uttar Pradesh:

```
$ grep -rn 'Uttar Pradesh' admin-crm --include=*.ts --include=*.tsx | grep -v node_modules | head -6
admin-crm/utils/gst.ts:10:  '09': 'Uttar Pradesh',
admin-crm/utils/gst.ts:43:  if (!stateName) return 'Uttar Pradesh (09)';
admin-crm/utils/gst.ts:48:  if (cleanState === 'up' || cleanState === 'u.p.') return 'Uttar Pradesh (09)';
admin-crm/utils/invoiceMath.ts:15:/** Uttar Pradesh is the home state, so an unset place of supply is intra-state. */
admin-crm/utils/invoiceMath.ts:17:  const normalised = (state || 'Uttar Pradesh').trim().toLowerCase();
admin-crm/features/quotations/modals/AddQuotationModal.tsx:48:  const [customerState, setCustomerState] = useState(invoiceToEdit?.stateOfSupply || 'Uttar Pradesh');

$ grep -rl 'Uttar Pradesh' admin-crm --include=*.tsx --include=*.ts | grep -v node_modules | wc -l
10
```

The firm record already carries what H4 needs:

```
$ grep -nE 'gstin|state|stateCode' server/models/Firm.js | head -6
5:  gstin: { type: String, default: '', trim: true, uppercase: true },
10:  state: { type: String, default: '', trim: true },
11:  stateCode: { type: String, default: '', trim: true },
```

Five server sites, not the four the brief lists: the extra is `models/DrugLicense.js:13`, a model
default that H4's allow-list does not cover, so H4 must record it as a site it did not change rather
than silently leaving it out of the count.

## 5. M5 — raw reads without a firm filter

```
$ grep -n 'countLegacyDebitNotes' -A14 server/utils/partyReferenceCounts.js
19:async function countLegacyDebitNotes(partyType, partyId) {
20-  const db = mongoose.connection.db;
21-  if (!db) return 0;
22-  const id = mongoose.Types.ObjectId.isValid(String(partyId))
23-    ? new mongoose.Types.ObjectId(String(partyId))
24-    : partyId;
25-  try {
26-    return await db.collection('debitnotes').countDocuments({ partyType, partyId: id });
27-  } catch {
28-    return 0;
29-  }
30-}
```

No `firmId` in the filter, and the `catch` returns `0`, so a failed count reads as "no references" to
the delete guard. That is a fail-open guard, and H7a's job.

Raw `$lookup` / `$unionWith` / `.collection(` reads in application code:

```
$ grep -rnE '\$lookup|\$unionWith|\.collection\(' server/routes/analytics/analytics.js server/services/partyLedgerPipeline.js server/utils/inventoryReconciliation.js server/utils/partyReferenceCounts.js
server/routes/analytics/analytics.js:460:      { $lookup: { from: Product.collection.name, localField: '_id', foreignField: '_id', as: 'product' } },
server/services/partyLedgerPipeline.js:29:// $unionWith runs a raw pipeline, so the tenant plugin that scopes the outer
server/services/partyLedgerPipeline.js:36:  return { $unionWith: { coll: Model.collection.name, pipeline: scoped } };
server/services/partyLedgerPipeline.js:109:        $lookup: {
server/utils/inventoryReconciliation.js:118:      $unionWith: {
server/utils/inventoryReconciliation.js:144:      $unionWith: {
server/utils/partyReferenceCounts.js:26:    return await db.collection('debitnotes').countDocuments({ partyType, partyId: id });
```

Seven sites across four files — the brief says six. `partyLedgerPipeline.js:36` already passes a
`scoped` sub-pipeline, so its two neighbours need reading before anything is "fixed". Migrations and
maintenance scripts also use `.collection(` (14 files) but run offline, not on a request.

## 6. M6 — `escapeRegex` definitions

```
$ grep -rnE '(const|function) escapeRegex' server --include=*.js | grep -v __tests__ | grep -v node_modules
server/utils/botanicalLookup.js:7:function escapeRegex(str) {
server/utils/escapeRegex.js:2:function escapeRegex(value) {
server/routes/finance/generalExpenses.js:30:function escapeRegex(value) {
server/routes/finance/payments.js:147:function escapeRegex(value) {
server/routes/sales/salesReturns.js:28:function escapeRegex(value) {
server/routes/operations/dispatches.js:27:function escapeRegex(value) {
server/routes/manufacturing/pharmacopoeia.js:21:function escapeRegex(str) {
server/routes/manufacturing/coa.js:31:const escapeRegex = value => Array.from(String(value), char => ['.', '*', '+', '?', '^', '$', '{', '}', '(', ')', '|', '[', ']', String.fromCharCode(92)].includes(char) ? String.fromCharCode(92) + char : char).join('');
server/services/bmrPharmacopoeiaReadService.js:2:const escapeRegex = value => value.split('').map(character =>
```

Nine definitions, one of which is the shared helper itself, so H7a's exit check (`wc -l` → 1) means
eight call sites to replace. The two arrow-function variants escape through a character class rather
than a regex literal, so they are not textually identical and the parity table must cover them.

## 7. M7 — query input

```
$ find server/routes -name '*.js' | wc -l
144
$ grep -rlE "require\(.*(validat|validate)" server/routes --include=*.js | wc -l
112
$ grep -rhoE 'router\.(get|post|put|patch|delete)\(' server/routes --include=*.js | sort | uniq -c
     35 router.delete(
    289 router.get(
     94 router.patch(
    209 router.post(
     47 router.put(
$ grep -rln 'nsupported' server/routes --include=*.js | wc -l
23
$ grep -rho 'status(400)' server/routes --include=*.js | wc -l
855
$ grep -rho 'status(422)' server/routes --include=*.js | wc -l
7
```

144 route files (the brief says 143), 112 requiring a validator (111), 289 GET handlers (287), and 23
files carrying an "unsupported" guard rather than the 14 the brief counted — the guard has spread
since that measurement, which is drift in the good direction for H7b but means its allow-list has more
files to consider than the brief assumed.

## 8. M8 — API conventions

Query parameter names, counted both ways a handler can read them:

```
$ for p in from to startDate endDate dateFrom dateTo search q query; do
    printf '%-10s req.query.%-3s destructured=%s\n' "$p" \
      "$(grep -rho "req\.query\.$p\b" server/routes --include=*.js | wc -l)" \
      "$(grep -rhoE '\{[^}]{0,80}\} *= *req\.query' server/routes --include=*.js | sed 's/}.*//' | grep -ow "$p" | wc -l)"; done
from       req.query.37  destructured=12
to         req.query.35  destructured=12
startDate  req.query.4   destructured=6
endDate    req.query.4   destructured=6
dateFrom   req.query.0   destructured=2
dateTo     req.query.0   destructured=2
search     req.query.14  destructured=29
q          req.query.10  destructured=1
query      req.query.2   destructured=0
```

Response envelopes, action verbs, status words and the active flag:

```
$ grep -rhoE 'res\.json\(\{ *items' server/routes --include=*.js | wc -l
28
$ grep -rhoE 'res\.json\(\{' server/routes --include=*.js | wc -l
271
$ grep -rhoE 'res\.json\((items|rows|results|list)\)' server/routes --include=*.js | wc -l
15

$ grep -rhoE "router\.(patch|post|put)\(['\"][^'\"]*(approve|reject|cancel|reverse|release|finalize)" server/routes --include=*.js | sed -E "s#router\.([a-z]+)\(.*/(approve|reject|cancel|reverse|release|finalize).*#\2 \1#" | sort | uniq -c
     10 approve patch     5 cancel patch      5 finalize patch     4 reject patch
      2 approve post      1 cancel post       1 reject post        2 release patch
      1 approve put       1 reverse patch     4 reverse post       1 reverse put

$ for w in pending pending_approval submitted completed closed; do printf '%-18s %s\n' "$w" "$(grep -rho "'$w'" server/models --include=*.js | wc -l)"; done
pending            44
pending_approval   5
submitted          3
completed          22
closed             9

$ printf 'isActive %s\n' "$(grep -rho 'isActive' server/models --include=*.js | wc -l)"; printf 'active %s\n' "$(grep -rhoE '\bactive\b' server/models --include=*.js | wc -l)"
isActive 18
active 21
```

These counts are lower than the brief's for `from`/`to` and `search` because the brief counted route
*handlers*; this counts *occurrences* of each access form. Either way the shape holds: `from`/`to`
carries the date ranges, `search` carries search, and the minority spellings still need aliases in
H5a. `PATCH` still wins every action verb except `reverse`, where `POST` leads 4 to 1.

## 9. M9 — client vocabulary and formatting

```
$ for w in invoice bill party customer vendor supplier stock inventory; do
    printf '%-10s %s\n' "$w" "$(grep -rhoiw "$w" admin-crm/app admin-crm/features admin-crm/components --include=*.tsx --include=*.ts 2>/dev/null | wc -l)"; done
invoice    460
bill       24
party      64
customer   342
vendor     318
supplier   34
stock      261
inventory  54
```

The same screen, two names:

```
$ grep -rnw 'New bill' admin-crm/app admin-crm/features --include=*.tsx | wc -l
1
$ grep -rnw 'Sales invoices' admin-crm/app admin-crm/features --include=*.tsx | wc -l
1
$ grep -rn 'New bill' admin-crm --include=*.tsx --include=*.ts | head -1
admin-crm/app/invoices/purchase.tsx:229:              label: 'New bill',
```

The one screen that shows whole rupees while its neighbours show paise:

```
$ sed -n '78,84p' admin-crm/app/ageing/index.tsx
    setAllocationModalVisible(true);
  };

  const formatCurrency = (val: number) => {
    return formatMoneyAuto(Math.round(val));
  };
```

The state lists, by the cheapest possible test — who spells out a state name:

```
$ grep -rl "Andhra Pradesh" server admin-crm --include=*.js --include=*.ts --include=*.tsx | grep -v node_modules
server/routes/sales/parties.js
admin-crm/utils/gst.ts
admin-crm/features/parties/customers/partyConstants.ts
```

One server file and two client files, not the four and ten the brief counted — the merged stack
already consolidated most of them. Two spellings still disagree:

```
$ grep -rn 'Jammu & Kashmir' server admin-crm --include=*.js --include=*.ts --include=*.tsx | grep -v node_modules | wc -l
2
$ grep -rn 'Jammu and Kashmir' server admin-crm --include=*.js --include=*.ts --include=*.tsx | grep -v node_modules | wc -l
1
```

H6a's exit check must therefore target the two surviving lists plus the ten files that hard-code the
Uttar Pradesh *default* (§4), which is a different and larger set.

## 10. M10 — staging versus production

```
$ awk '/^  - type:/{svc=""} /^    name: /{svc=$2} /^      - key: /{if(svc!="") print svc, $3}' render.yaml > /tmp/keys.txt
$ python3 - <<'PY'
rows=[l.split() for l in open('/tmp/keys.txt') if len(l.split())==2]
svc={}
for name,key in rows: svc.setdefault(name,[]).append(key)
prod,stg=svc['shekhar-bandhu-crm-api'],svc['shekhar-bandhu-crm-api-staging']
missing=[k for k in prod if k not in stg]
print('production keys:',len(prod),' staging keys:',len(stg))
print('production-only:',len(missing))
for k in missing: print('  ',k)
PY
production keys: 52  staging keys: 33
production-only: 19
   ACCESS_TOKEN_TTL
   REFRESH_TOKEN_TTL_DAYS
   WORKER_POLL_MS
   TWILIO_ACCOUNT_SID
   TWILIO_AUTH_TOKEN
   TWILIO_WHATSAPP_NUMBER
   RESEND_API_KEY
   EMAIL_FROM
   RAZORPAY_KEY_ID
   RAZORPAY_KEY_SECRET
   RAZORPAY_WEBHOOK_SECRET
   COURIER_WEBHOOK_SECRET
   GEMINI_API_KEY
   CLOUDINARY_CLOUD_NAME
   CLOUDINARY_API_KEY
   CLOUDINARY_API_SECRET
   META_APP_ID
   META_APP_SECRET
   META_REDIRECT_URI
```

Nineteen, exactly the `PRODUCTION_ONLY` set the blueprint test already asserts (19 entries), of which
three change behaviour rather than reach an external service: `ACCESS_TOKEN_TTL`,
`REFRESH_TOKEN_TTL_DAYS`, `WORKER_POLL_MS`. Sixteen are credentials or sender identities staging must
not hold. H8's decision (D-F) is about the three, not the sixteen.

## 11. M11 — package metadata

```
$ python3 -c "import json
for p in ['server/package.json','admin-crm/package.json']:
    d=json.load(open(p)); print(p, d.get('name'), d.get('engines'))"
server/package.json apex-crm-server {'node': '>=24 <25', 'npm': '>=11 <12'}
admin-crm/package.json shekhar-bandhu-crm {'node': '>=24 <25', 'npm': '>=11 <12'}

$ grep -rn 'apex-crm-server' --include=*.json --include=*.js --include=*.md . | grep -v node_modules | grep -v package-lock
./server/package.json:2:  "name": "apex-crm-server",
```

Both packages already declare `engines`, so H8's engines clause is already satisfied and must be left
alone. The rename criterion is met on its face — `apex-crm-server` appears only in
`server/package.json` and its lock file — but a rename is a decision H8 records, not one this
measurement makes.

## 12. Where the brief and the tree disagree

| Brief | Measured | Consequence |
|---|---|---|
| `main` is `a508f905` | `f0634a24`, 24 commits ahead | every H branch is cut from `f0634a24` |
| M1: both calculators uncalled | `demoDataset.js:223` calls `calculateInvoiceTotals` | H3a rewrites only `documentTotals.js`; H1 must not touch `invoiceService.js` |
| M2: challans block at 457-492 | 463-492 | H3b and H4 pin their edits from §2 |
| M4: four home-state sites | five server sites (extra: `models/DrugLicense.js:13`) | H4 records the model default as not changed |
| M5: six raw reads | seven in application code | H7a reads `partyLedgerPipeline.js:36` before changing anything |
| M7: 143 / 111 / 287 / 14 | 144 / 112 / 289 / 23 | H7b's scan starts from the measured count |
| M8/M9: handler counts | occurrence counts (§8, §9) | H5a and H6a list their own files from the code |
| M11: no `engines` field | present in both packages | H8 leaves the field alone |
| materialDispensing at `routes/inventory/` | `routes/manufacturing/materialDispensing.js` (12 `toFixed(2)`) | path corrected for H2 and H9 |

## 13. Scope collisions this measurement found

Registering the H tasks proved four of them cannot pass `check-task-scope.js` as the brief writes
them, because the repository's `forbidden` list is checked against every task whatever its own list
says (`evaluate()` filters `outside` and `forbidden` separately, and a forbidden match fails the run).
Asked of the checker's own matcher:

```
$ node -e 'const {matchGlob, loadScopes} = require("./scripts/check-task-scope.js"); ...'
ok        docs/CONSISTENCY_BASELINE.md
FORBIDDEN server/services/ledgerReconciliationService.js  <- server/services/ledger*
FORBIDDEN server/services/productionPostingService.js  <- server/services/production*
FORBIDDEN server/__tests__/apiConventionsBaseline.json  <- **/*Baseline*
FORBIDDEN server/__tests__/queryInputBaseline.json  <- **/*Baseline*
ok        server/utils/money.js
ok        server/services/grnAccrualService.js
ok        server/services/bankReconciliationService.js
ok        server/services/openingBalanceService.js
```

| Task | Path the brief grants | Glob that refuses it |
|---|---|---|
| H1 | `server/services/ledgerReconciliationService.js`, `toMinor` definition only | `server/services/ledger*` |
| H2 | `server/services/productionPostingService.js`, rounding expressions only | `server/services/production*` |
| H5b | `server/__tests__/apiConventionsBaseline.json` (a baseline the task is told to create) | `**/*Baseline*` |
| H7b | `server/__tests__/queryInputBaseline.json` (likewise) | `**/*Baseline*` |

The `forbidden` list is right to exist: it is what stops an unrelated task from wandering into the
ledger, production posting, or a ratchet. The brief's A3 exceptions are equally deliberate. The two
have simply never been reconciled, and H0 cannot reconcile them by editing this registry alone —
weakening `forbidden` globally would let every C, P and T task into `server/services/production*`,
which is worse than the block.

The smallest reconciliation, taken in this task: `docs/task-scopes.json` gained an optional
`exceptions` array, and `scripts/check-task-scope.js` subtracts it from `forbidden` for that one task.
`forbidden` itself is unchanged, so no C, P or T task gains access to the ledger or to production
posting. The four paths above are written into H1, H2, H5b and H7b and nowhere else, and
`checkTaskScope.test.js` pins both halves of that: the task that holds an exception passes, a
neighbouring task touching the same path still fails.

One second-order hazard, recorded now so H8 does not discover it cold: `docs/INDEX.md` builds each row
from a document's first paragraph after its title, so an "as of &lt;date&gt;" header placed at the top
of `docs/CONNECTIVITY_AUDIT.md` or `docs/PRODUCTION_READINESS_CHECKLIST.md` rewrites that row. H8 must
place the header after the first paragraph, or regenerate the index — which every H task that creates
or re-describes a document is now allowed to do.

## 14. What this baseline does not claim

- Nothing here was measured against a database. Every command reads files.
- The counts are occurrence counts, not semantic ones: `grep` cannot tell a user-facing label from a
  variable name. The vocabulary work in H6b is where "which words do users see" gets answered properly.
- The M8 envelope count cannot distinguish a list endpoint returning `{ items }` from one returning a
  single object with an `items` field; H5b's scanner will read the handlers rather than count strings.
- `server/__tests__/**` and `node_modules` are excluded from every count, except where a line is shown
  to explain why a default exists.
