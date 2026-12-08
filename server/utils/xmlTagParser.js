/**
 * Extract bounded text values from a small, known-tag XML payload without
 * backtracking regular expressions. Tags are static application constants.
 */
function extractXmlTagValues(xml, tag, maxValueLength = 256, maxMatches = 1000) {
  if (typeof xml !== 'string' || typeof tag !== 'string' || !/^[A-Z][A-Z0-9_]{0,63}$/.test(tag)) {
    return [];
  }
  const opening = `<${tag}>`;
  const closing = `</${tag}>`;
  const values = [];
  let cursor = 0;

  while (values.length < maxMatches) {
    const openIndex = xml.indexOf(opening, cursor);
    if (openIndex === -1) break;
    const valueStart = openIndex + opening.length;
    const closeIndex = xml.indexOf(closing, valueStart);
    if (closeIndex === -1 || closeIndex - valueStart > maxValueLength) return [];
    values.push(xml.slice(valueStart, closeIndex));
    cursor = closeIndex + closing.length;
  }

  return values;
}

module.exports = { extractXmlTagValues };
