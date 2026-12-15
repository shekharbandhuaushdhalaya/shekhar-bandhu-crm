const express = require('express');

// One mount point, several concerns behind it. Each group keeps the position it held
// when this was a single 3744-line file, so registration order — and therefore which
// route answers a request — is unchanged.
const router = express.Router();

router.use(require('./batchProductions/planning'));
router.use(require('./batchProductions/listing'));
router.use(require('./batchProductions/create'));
router.use(require('./batchProductions/lifecycle'));
router.use(require('./batchProductions/qcRelease'));
router.use(require('./batchProductions/corrections'));
router.use(require('./batchProductions/readViews'));
router.use(require('./batchProductions/documents'));
router.use(require('./batchProductions/analytics'));
router.use(require('./batchProductions/labelReconciliation'));
router.use(require('./batchProductions/jobWork'));
router.use(require('./batchProductions/dualEsign'));
router.use(require('./batchProductions/batchQr'));

module.exports = router;
