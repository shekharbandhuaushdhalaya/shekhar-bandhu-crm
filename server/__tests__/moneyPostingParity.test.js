const { toMinor, mulMinor } = require('../utils/money');

// The expressions the four posting paths used before this task, kept as the golden: the
// shared module must return the same paise for the amounts a firm actually posts.
const asPaiseBefore = value => Math.round(Number(value || 0) * 100);
const asProductBefore = (quantity, rate) => Math.round(quantity * rate * 100);

const RUPEES = [0, 1, 0.01, 12.34, 45.67, 100, 999.99, 1234567.89];
const PRODUCTS = [
  [12, 45.67],
  [1, 100],
  [0.5, 250],
  [3, 33.33],
  [100, 1.5],
  [7.25, 12.4],
  [2, 0.01],
  [250, 8.4],
];

test.each(RUPEES)('%p rupees keep the paise the posting paths used to write', rupees => {
  expect(toMinor(rupees)).toBe(asPaiseBefore(rupees));
});

test.each(PRODUCTS)('a quantity of %p at %p keeps its paise', (quantity, rate) => {
  expect(mulMinor(quantity, rate)).toBe(asProductBefore(quantity, rate));
});

test('the one place it differs is the place that was wrong', () => {
  // A third decimal place is where the float multiply loses a paisa; nothing on these
  // posting paths carries one, which is why the goldens above are unchanged.
  expect(toMinor(1.005)).toBe(101);
  expect(asPaiseBefore(1.005)).toBe(100);
});
