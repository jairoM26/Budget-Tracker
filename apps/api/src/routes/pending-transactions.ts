import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { validate, validateQuery } from "../middleware/validate";
import {
  listPendingTransactionsSchema,
  updatePendingTransactionSchema,
  batchActionSchema,
  suggestCategorySchema,
} from "../validators/pending-transactions";
import * as pendingTxController from "../controllers/pending-transactions";

const router = Router();

router.use(authenticate);

router.get("/", validateQuery(listPendingTransactionsSchema), pendingTxController.list);
router.get("/:id", pendingTxController.getById);
router.patch("/:id", validate(updatePendingTransactionSchema), pendingTxController.update);
router.post("/:id/approve", pendingTxController.approve);
router.post("/:id/reject", pendingTxController.reject);
router.post("/batch-approve", validate(batchActionSchema), pendingTxController.batchApprove);
router.post("/batch-reject", validate(batchActionSchema), pendingTxController.batchReject);
router.post("/suggest-category", validate(suggestCategorySchema), pendingTxController.suggest);

export default router;
