// Ceilings for reads that answer a screen rather than a request the caller bounded.
// Above LIST_CAP a screen needs pagination, not a bigger response; MASTER_LIMIT is for
// tables a screen renders whole (monographs, schemes, products).
const LIST_CAP = 500;
const MASTER_LIMIT = 5000;

module.exports = { LIST_CAP, MASTER_LIMIT };
