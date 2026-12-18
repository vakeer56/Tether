import { Router } from 'express';
import {
  generateMatches,
  getMatch,
  listMatches,
  refreshMatches,
} from '../controllers/matchController.js';
import { validate } from '../middleware/validate.js';
import {
  generateMatchesSchema,
  listMatchesQuerySchema,
} from '../validators/matchValidator.js';

const router = Router({ mergeParams: true });

router.post('/', validate(generateMatchesSchema), generateMatches);
router.get('/', validate(listMatchesQuerySchema, 'query'), listMatches);
router.post('/refresh', validate(generateMatchesSchema), refreshMatches);
router.get('/:matchId', getMatch);

export default router;
