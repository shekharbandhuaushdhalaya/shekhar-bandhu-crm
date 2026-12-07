const { extractXmlTagValues } = require('../utils/xmlTagParser');

describe('bounded Tally XML tag extraction', () => {
  test('extracts bounded repeated values and ignores unrelated tags', () => {
    expect(extractXmlTagValues('<VOUCHERNUMBER>VP-001</VOUCHERNUMBER><AMOUNT>12.50</AMOUNT><AMOUNT>8</AMOUNT>', 'AMOUNT', 64))
      .toEqual(['12.50', '8']);
  });

  test('rejects unterminated and oversized values without regex backtracking', () => {
    expect(extractXmlTagValues('<AMOUNT>' + '9'.repeat(10000), 'AMOUNT', 64)).toEqual([]);
    expect(extractXmlTagValues('<AMOUNT>' + '9'.repeat(65) + '</AMOUNT>', 'AMOUNT', 64)).toEqual([]);
  });

  test('rejects non-static tag names and malformed payload types', () => {
    expect(extractXmlTagValues({}, 'AMOUNT')).toEqual([]);
    expect(extractXmlTagValues('<AMOUNT>1</AMOUNT>', 'AMOUNT><OTHER')).toEqual([]);
  });
});
