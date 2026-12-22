const express = require('express');
const { authorize } = require('../../middleware/authorize');
const { sendInternalError } = require('../../utils/sendInternalError');
const { loadTdsTcsSummary } = require('../../services/tdsTcsSummaryService');
const { isTdsTcsEnabled } = require('../../utils/taxSettings');

const router = express.Router();

// GET /api/finance/tds-tcs-summary — Total TCS collected grouped by month & customer
router.get('/tds-tcs-summary', authorize('report:view'), async (req, res) => {
  try {
    const now = new Date();
    const dateFilter = {};
    const { from, to } = req.query;
    if (from || to) {
      dateFilter.date = {};
      if (from) dateFilter.date.$gte = new Date(from);
      if (to) dateFilter.date.$lte = new Date(to);
    }

    const summary = await loadTdsTcsSummary({ now, dateFilter });
    // The tables keep whatever history exists; `enabled` is what a screen needs to decide
    // whether to offer the module at all.
    res.json({ ...summary, enabled: await isTdsTcsEnabled(req.user?.firmId) });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

module.exports = router;
