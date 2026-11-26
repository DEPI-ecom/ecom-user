
import { Router } from "express";

import {
    getProfile,
    updateProfile
} from "../controllers/user.controller.js";

import {
    getAddresses,
    createAddress,
    updateAddress,
    deleteAddress
} from "../controllers/address.controller.js";

import { authenticate } from "../middleware/auth.middleware.js";

const router = Router();

router.use(authenticate);

// User profile
router.get("/me", getProfile);
router.put("/me", updateProfile);

// User addresses
router.get("/me/addresses", getAddresses);
router.post("/me/addresses", createAddress);
router.put("/me/addresses/:addressId", updateAddress);
router.delete("/me/addresses/:addressId", deleteAddress);

export default router;
