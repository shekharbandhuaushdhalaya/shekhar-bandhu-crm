const express = require('express');
const { z } = require('zod');
const { validate } = require('../../middleware/validate');
const { authorize } = require('../../middleware/authorize');
const automationRules = require('../../services/automationRules');
const { respondWithError } = require('../../utils/httpErrors');

const router = express.Router();

// Shape only. Which keys a rule accepts is the rule's own business, checked in
// automationRules.updateRule against that rule's strict schema.
const rulePatchSchema = z.object({
  enabled: z.boolean().optional(),
  config: z.record(z.string(), z.unknown()).optional(),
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
// `?dryRun=1` answers that question and writes nothing; without it the rule really runs.
router.post('/rules/:type/run', authorize('decision:manage'), async (req, res) => {
  try {
    const dryRun = req.query.dryRun === '1' || req.query.dryRun === 'true';
    res.json(await automationRules.runRule(req.params.type, { dryRun }));
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the automation request' });
  }
});

module.exports = router;
