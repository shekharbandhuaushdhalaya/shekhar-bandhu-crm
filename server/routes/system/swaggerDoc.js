const express = require('express');
const spec = require('../../docs/openapi.json');

const router = express.Router();

// GET /api/docs/openapi.json — the specification is generated from the routers
// by scripts/generate-openapi.cjs, so it cannot drift from the mount table.
router.get('/openapi.json', (req, res) => res.json(spec));

module.exports = router;
