// authRoutes.js
// Defines all the URL endpoints for the auth module.
// The prefix /api/auth is added in app.js when mounting this router.

import express from "express";
import { login, refresh, logout, updateFcmToken, changePassword} from "../controllers/authController.js";
import authMiddleware from "../middlewares/authMiddleware.js";

const router = express.Router();

// Public routes — no token needed
router.post("/login", login);
router.post("/refresh", refresh);
router.post("/logout", logout);

// Protected route — requires valid access token
router.post("/update-fcm-token", authMiddleware, updateFcmToken);
router.put("/change-password", authMiddleware, changePassword);

export default router;