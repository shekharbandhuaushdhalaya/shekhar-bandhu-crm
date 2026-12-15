const express = require('express');

// One mount point for the MR field API. Each group below holds one part of the MR
// surface; they are mounted in the order the routes had when this was a single file.
const router = express.Router();

router.use(require('./medicalReps/master'));
router.use(require('./medicalReps/assignments'));
router.use(require('./medicalReps/attendance'));
router.use(require('./medicalReps/visits'));
router.use(require('./medicalReps/expenses'));
router.use(require('./medicalReps/tourPlans'));
router.use(require('./medicalReps/doctorMatrix'));
router.use(require('./medicalReps/samples'));
router.use(require('./medicalReps/reports'));
router.use(require('./medicalReps/leaves'));
router.use(require('./medicalReps/roi'));
router.use(require('./medicalReps/journeyPlans'));
router.use(require('./medicalReps/fieldOps'));

module.exports = router;
