const { scan } = require('../scripts/route-payload-scan');

// The audit that produced this test started from "369 mutating registrations
// against 278 validate( calls". The difference was not a gap: 18 are retired
// stubs that answer 410 without reading a payload, 71 read only params, and 2
// parsed inline. The invariant worth holding is the narrow one below.
test('no route sends a payload to a model without parsing it', () => {
  const { unparsed } = scan();
  expect(Object.keys(unparsed)).toEqual([]);
});

test('the scan actually inspects the route table', () => {
  const { registrations, parsed } = scan();
  // A scan that silently matches nothing would pass the test above for the
  // wrong reason. These floors are the current counts, rounded down.
  expect(registrations).toBeGreaterThan(350);
  expect(parsed).toBeGreaterThan(250);
});
