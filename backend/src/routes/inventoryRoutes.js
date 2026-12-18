import { Router } from 'express';
import multer from 'multer';
import {
  confirmImport,
  createInventory,
  getInventory,
  listInventory,
  patchInventoryStock,
  previewImport,
  removeInventory,
  updateInventory,
} from '../controllers/inventoryController.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  createInventorySchema,
  csvConfirmSchema,
  listInventoryQuerySchema,
  stockUpdateSchema,
  updateInventorySchema,
} from '../validators/inventoryValidator.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 2 * 1024 * 1024, // 2 MB
  },
});

const router = Router();

router.use(authenticate);

router.get('/', validate(listInventoryQuerySchema, 'query'), listInventory);
router.post('/', validate(createInventorySchema), createInventory);
router.post('/import/preview', upload.single('file'), previewImport);
router.post('/import/confirm', validate(csvConfirmSchema), confirmImport);
router.get('/:id', getInventory);
router.patch('/:id', validate(updateInventorySchema), updateInventory);
router.patch('/:id/stock', validate(stockUpdateSchema), patchInventoryStock);
router.delete('/:id', removeInventory);

export default router;
