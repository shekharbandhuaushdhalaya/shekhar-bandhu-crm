const REGEX_META_CHARACTERS = '.*+?^${}()|[]\\';
const escapeRegex = value => value.split('').map(character =>
  REGEX_META_CHARACTERS.includes(character) ? '\\' + character : character
).join('');

function buildNameMatchers(rawMaterials = []) {
  const matchers = new Map();
  const conditions = [];
  for (const material of rawMaterials) {
    // A populated reference carries _id; a bare ingredient may carry only the
    // name, and main resolved those by name, so keep that key as the fallback.
    const id = String(material._id || material.name || '');
    const name = String(material.name || '').trim();
    if (!name) {
      matchers.set(id, []);
      continue;
    }
    const botanicalName = String(material.botanicalName || '').trim();
    const patterns = [new RegExp(`^${escapeRegex(name)}$`, 'i')];
    if (botanicalName) patterns.push(new RegExp(`^${escapeRegex(botanicalName)}$`, 'i'));
    matchers.set(id, patterns);
    conditions.push({ ayurvedicName: patterns[0] });
    if (patterns[1]) conditions.push({ botanicalName: patterns[1] });
  }
  return { matchers, conditions };
}

async function loadBmrPharmacopoeiaReadData({ rawMaterials = [], PharmacopoeiaEntry }) {
  const { matchers, conditions } = buildNameMatchers(rawMaterials);
  const entriesByMaterialId = new Map();
  if (!conditions.length) return entriesByMaterialId;

  const entries = await PharmacopoeiaEntry.find({ $or: conditions }).lean();
  for (const material of rawMaterials) {
    const key = String(material._id || material.name || '');
    const patterns = matchers.get(key) || [];
    if (!patterns.length) continue;
    const entry = entries.find(candidate =>
      patterns.some((pattern, index) => pattern.test(String(index === 0
        ? candidate.ayurvedicName || ''
        : candidate.botanicalName || '')))
    );
    if (entry) entriesByMaterialId.set(key, entry);
  }
  return entriesByMaterialId;
}

module.exports = { loadBmrPharmacopoeiaReadData };