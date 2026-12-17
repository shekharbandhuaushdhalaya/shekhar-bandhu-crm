const express = require('express');
const { z } = require('zod');
const { validate } = require('../../middleware/validate');
const { authorize } = require('../../middleware/authorize');
const automationRules = require('../../services/automationRules');
const { respondWithError } = require('../../utils/httpErrors');

const router = express.Router();

const rulePatchSchema = z.object({
  enabled: z.boolean().optional(),
  config: z.object({
    warningDays: z.number().int().min(1).max(365).optional(),
    includeQcStatus: z.array(z.enum(['approved', 'under_test', 'rejected'])).optional(),
    minQty: z.number().min(0).optional(),
  }).optional(),
});

router.get('/rules', authorize('decision:view'), async (req, res) => {
  try {
    res.json(await automationRules.listRules());
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the automation request' });
  }
});

router.patch('/rules/:type', authorize('decision:manage'), validate(rulePatchSchema), async (req, res) => {
  try {
    res.json(await automationRules.updateRule(req.params.type, req.body));
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the automation request' });
  }
});

// Manual run, so an owner can see what a rule would raise before turning it on.
router.post('/rules/:type/run', authorize('decision:manage'), async (req, res) => {
  try {
    res.json(await automationRules.runRule(req.params.type));
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the automation request' });
  }
});

module.exports = router;
