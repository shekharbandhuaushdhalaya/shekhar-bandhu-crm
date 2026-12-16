/**
 * Boxes are how stock is entered; pieces are how stock is counted. One place converts,
 * so a model hook, a migration and a reconciliation report cannot disagree.
 *
 * Returns null when the conversion is impossible (a quantity with no packing size), which
 * callers must treat as "needs a person", never as zero.
 */
function baseFromBoxes(boxes, packing) {
  const count = Number(boxes || 0);
  const perBox = Number(packing || 0);
  if (!perBox) return count === 0 ? 0 : null;
  return count * perBox;
}

module.exports = { baseFromBoxes };
