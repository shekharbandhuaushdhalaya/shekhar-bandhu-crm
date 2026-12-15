const ACCOUNTS = [
  // Assets
  { code: '1000', name: 'Current assets', type: 'asset', isGroup: true },
  { code: '1010', name: 'Cash in hand', type: 'asset', systemKey: 'cash' },
  { code: '1020', name: 'Bank accounts', type: 'asset', systemKey: 'bank' },
  { code: '1100', name: 'Trade receivables', type: 'asset', isGroup: true },
  { code: '1110', name: 'Sundry debtors', type: 'asset', systemKey: 'debtors' },
  { code: '1200', name: 'Inventory', type: 'asset', isGroup: true },
  { code: '1210', name: 'Raw material stock', type: 'asset', systemKey: 'stock_raw_material' },
  { code: '1220', name: 'Packing material stock', type: 'asset', systemKey: 'stock_packing_material' },
  { code: '1230', name: 'Finished goods stock', type: 'asset', systemKey: 'stock_finished_goods' },
  { code: '1300', name: 'GST input credit', type: 'asset', isGroup: true },
  { code: '1301', name: 'Input CGST', type: 'asset', systemKey: 'input_cgst', parentCode: '1300' },
  { code: '1302', name: 'Input SGST', type: 'asset', systemKey: 'input_sgst', parentCode: '1300' },
  { code: '1303', name: 'Input IGST', type: 'asset', systemKey: 'input_igst', parentCode: '1300' },
  { code: '1310', name: 'TDS receivable', type: 'asset', systemKey: 'tds_receivable' },
  { code: '1320', name: 'Payment gateway clearing', type: 'asset', systemKey: 'gateway_clearing', parentCode: '1000' },

  // Liabilities
  { code: '2000', name: 'Current liabilities', type: 'liability', isGroup: true },
  { code: '2010', name: 'Sundry creditors', type: 'liability', systemKey: 'creditors' },
  { code: '2020', name: 'GST payable', type: 'liability', isGroup: true },
  { code: '2021', name: 'Output CGST', type: 'liability', systemKey: 'output_cgst', parentCode: '2020' },
  { code: '2022', name: 'Output SGST', type: 'liability', systemKey: 'output_sgst', parentCode: '2020' },
  { code: '2023', name: 'Output IGST', type: 'liability', systemKey: 'output_igst', parentCode: '2020' },
  { code: '2030', name: 'TDS payable', type: 'liability', systemKey: 'tds_payable' },
  { code: '2040', name: 'Salary payable', type: 'liability', systemKey: 'salary_payable' },
  { code: '2050', name: 'Expense payable', type: 'liability', systemKey: 'expense_payable' },
  { code: '2060', name: 'Customer advances', type: 'liability', systemKey: 'customer_advances' },
  { code: '2070', name: 'TCS payable', type: 'liability', systemKey: 'tcs_payable', parentCode: '2000' },

  // Equity
  { code: '3000', name: "Owner's capital", type: 'equity', systemKey: 'capital' },
  { code: '3100', name: 'Retained earnings', type: 'equity', systemKey: 'retained_earnings' },

  // Income
  { code: '4000', name: 'Revenue', type: 'income', isGroup: true },
  { code: '4010', name: 'Sales - goods', type: 'income', systemKey: 'sales' },
  { code: '4020', name: 'Sales returns', type: 'income', systemKey: 'sales_returns' },
  { code: '4030', name: 'Other income', type: 'income', systemKey: 'other_income' },
  { code: '4040', name: 'Discount received', type: 'income', systemKey: 'discount_received' },

  // Expenses
  { code: '5000', name: 'Cost of materials', type: 'expense', isGroup: true },
  { code: '5010', name: 'Raw material consumed', type: 'expense', systemKey: 'cost_raw_material' },
  { code: '5020', name: 'Packing material consumed', type: 'expense', systemKey: 'cost_packing_material' },
  { code: '5030', name: 'Purchase returns', type: 'expense', systemKey: 'purchase_returns' },
  { code: '5100', name: 'Manufacturing overheads', type: 'expense', isGroup: true },
  { code: '5110', name: 'Direct labour', type: 'expense', systemKey: 'cost_labour' },
  { code: '5120', name: 'Factory overheads', type: 'expense', systemKey: 'cost_overhead' },
  { code: '5200', name: 'Operating expenses', type: 'expense', isGroup: true },
  { code: '5210', name: 'Freight outward', type: 'expense', systemKey: 'freight_outward' },
  { code: '5220', name: 'Sales commission', type: 'expense', systemKey: 'commission' },
  { code: '5230', name: 'Field expenses', type: 'expense', systemKey: 'field_expense' },
  { code: '5240', name: 'Discount allowed', type: 'expense', systemKey: 'discount_allowed' },
  { code: '5250', name: 'Bad debts', type: 'expense', systemKey: 'bad_debts' },
  { code: '5300', name: 'Administrative expenses', type: 'expense', isGroup: true },
  { code: '5310', name: 'Salaries and wages', type: 'expense', systemKey: 'salary_expense' },
  { code: '5320', name: 'Rent', type: 'expense', systemKey: 'rent' },
  { code: '5330', name: 'Utilities', type: 'expense', systemKey: 'utilities' },
  { code: '5340', name: 'Professional fees', type: 'expense', systemKey: 'professional_fees' },
  { code: '5350', name: 'Bank charges', type: 'expense', systemKey: 'bank_charges' },
  { code: '5360', name: 'Rounding differences', type: 'expense', systemKey: 'rounding' },
];

module.exports = { ACCOUNTS };
