const { evaluateWithholding, hasValidPan, rateFor } = require('../utils/vendorTds');


const contractor = { tdsSection: '194C', deducteeType: 'company', pan: 'AAACS1234A' };
const individual = { tdsSection: '194C', deducteeType: 'non_company', pan: 'AAAPA1234A' };
const buyerAboveFloor = 500000000; // ₹50 crore

it('194C deducts 2% to a company and 1% to an individual, once the year crosses ₹1,00,000', () => {
  const company = evaluateWithholding({ vendor: contractor, paymentsThisYear: 150000, largestPayment: 50000 });
  const person = evaluateWithholding({ vendor: individual, paymentsThisYear: 150000, largestPayment: 50000 });
  expect(company.applicable).toBe(true);
  expect(company.rate).toBe(0.02);
  expect(company.deduction).toBe(3000);
  expect(person.rate).toBe(0.01);
  expect(person.deduction).toBe(1500);
});

it('194C stays out when neither the single payment nor the year crosses a floor', () => {
  const decision = evaluateWithholding({ vendor: contractor, paymentsThisYear: 40000, largestPayment: 10000 });
  expect(decision.applicable).toBe(false);
  expect(decision.deduction).toBe(0);
  expect(decision.reason).toMatch(/under ₹30,000/);
});

it('one payment above ₹30,000 deducts on the whole payment even below the annual floor', () => {
  const decision = evaluateWithholding({ vendor: contractor, paymentsThisYear: 45000, largestPayment: 45000 });
  expect(decision.applicable).toBe(true);
  expect(decision.taxableAmount).toBe(45000);
  expect(decision.deduction).toBe(900);
});

it('the deduction is the tax on the whole year, less what is already withheld', () => {
  const decision = evaluateWithholding({
    vendor: contractor,
    paymentsThisYear: 200000,
    largestPayment: 60000,
    deductedThisYear: 2000,
  });
  expect(decision.deduction).toBe(2000); // 2% of 2,00,000 is 4,000; 2,000 is already in
  expect(decision.reason).toMatch(/less ₹2,000 already withheld/);
});

it('a fully withheld year asks for nothing more, and says so instead of showing ₹0', () => {
  const decision = evaluateWithholding({
    vendor: contractor,
    paymentsThisYear: 200000,
    largestPayment: 60000,
    deductedThisYear: 4000,
  });
  expect(decision.applicable).toBe(false);
  expect(decision.reason).toMatch(/Already withheld on the full ₹2,00,000/);
});

it('no PAN means the 206AA rate of 20%, whichever section the vendor carries', () => {
  const decision = evaluateWithholding({ vendor: { ...contractor, pan: '' }, paymentsThisYear: 150000, largestPayment: 50000 });
  expect(decision.rate).toBe(0.2);
  expect(decision.deduction).toBe(30000);
  expect(decision.reason).toMatch(/206AA/);
});

it('a PAN that fails the pattern is treated as no PAN at all', () => {
  expect(hasValidPan('AAACS1234A')).toBe(true);
  expect(hasValidPan('aaacs1234a')).toBe(true);
  expect(hasValidPan('PAN123')).toBe(false);
  expect(hasValidPan('AAACS12345')).toBe(false);
  expect(rateFor('194J', 'company', 'NOTAPAN')).toBe(0.2);
});

it('194Q deducts 0.1% only on the part above ₹50,00,000 of purchases', () => {
  const decision = evaluateWithholding({
    vendor: { tdsSection: '194Q', pan: 'AAACS1234A' },
    purchasesThisYear: 6000000,
    buyerTurnover: buyerAboveFloor,
  });
  expect(decision.applicable).toBe(true);
  expect(decision.taxableAmount).toBe(1000000);
  expect(decision.deduction).toBe(1000);
});

it('194Q does not apply to a buyer under ₹10 crore, and the reason names whose collection stands', () => {
  const decision = evaluateWithholding({
    vendor: { tdsSection: '194Q', pan: 'AAACS1234A' },
    purchasesThisYear: 9000000,
    buyerTurnover: 50000000,
  });
  expect(decision.applicable).toBe(false);
  expect(decision.reason).toMatch(/206C\(1H\)/);
});

it('194Q without a recorded turnover is a refusal, not an assumption', () => {
  const decision = evaluateWithholding({
    vendor: { tdsSection: '194Q', pan: 'AAACS1234A' },
    purchasesThisYear: 9000000,
    buyerTurnover: null,
  });
  expect(decision.applicable).toBe(false);
  expect(decision.reason).toMatch(/turnover/);
});

it('194J deducts 10% on a single payment above ₹50,000', () => {
  const decision = evaluateWithholding({ vendor: { tdsSection: '194J', pan: 'AAACS1234A' }, paymentsThisYear: 80000, largestPayment: 80000 });
  expect(decision.deduction).toBe(8000);
});

it('a vendor with no section is left alone even after large payments', () => {
  const decision = evaluateWithholding({ vendor: { tdsSection: '' }, paymentsThisYear: 900000 });
  expect(decision.applicable).toBe(false);
  expect(decision.section).toBe('none');
  expect(decision.reason).toMatch(/No TDS section/);
});
