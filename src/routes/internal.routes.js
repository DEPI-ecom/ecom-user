import { Router } from "express";

import { getInternalAddress } from "../controllers/address.controller.js";
import { authenticate } from "../middleware/auth.middleware.js";

const router = Router();

router.use(authenticate);

router.get("/users/:userId/addresses/:addressId", getInternalAddress);

export default router;