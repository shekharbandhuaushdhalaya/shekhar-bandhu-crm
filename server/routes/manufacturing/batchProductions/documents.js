const express = require('express');
const BatchProduction = require('../../../models/BatchProduction');
const { authorize } = require('../../../middleware/authorize');
const idempotency = require('../../../middleware/requiredIdempotency');
const schemas = require('../../../validation/schemas');
const { sendInternalError } = require('../../../utils/sendInternalError');
const { validate } = require('../../../middleware/validate');

const router = express.Router();

// PATCH /api/batch-productions/:id/documents — Add a supporting document
router.patch('/:id/documents', authorize('manufacturing:edit'), validate(schemas.batchDocumentAddSchema), idempotency, async (req, res) => {
  try {
    const { name, url } = req.body;
    if (!name || !url) return res.status(400).json({ error: 'Document name and url are required' });

    const batch = await BatchProduction.findById(req.params.id);
    if (!batch) return res.status(404).json({ error: 'Batch not found' });

    const { getRenamedFilename, appendDocument } = require('../../../utils/documentHelper');
    const cleanDocName = getRenamedFilename(name, 'batch', batch.batchNo || batch._id);
    const updatedBatch = await appendDocument(BatchProduction, req.params.id, cleanDocName, url);

    res.json(updatedBatch);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// DELETE /api/batch-productions/:id/documents — Remove a supporting document
router.delete('/:id/documents', authorize('manufacturing:edit'), validate(schemas.batchDocumentRemoveSchema), idempotency, async (req, res) => {
  try {
    const { url } = req.body;
    if (!url) return res.status(400).json({ error: 'Document URL is required' });

    const { removeDocument } = require('../../../utils/documentHelper');
    const updatedBatch = await removeDocument(BatchProduction, req.params.id, url);

    res.json(updatedBatch);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

module.exports = router;
