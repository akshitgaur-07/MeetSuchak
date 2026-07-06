// notificationRoutes.js
// Routes for notification-related endpoints

import express from "express";
import { saveExpoPushToken } from "../controllers/notificationController.js";
import authMiddleware from "../middlewares/authMiddleware.js";

const router = express.Router();

// POST /api/notifications/token
// Protected — user must be logged in to save their token
router.post("/token", authMiddleware, saveExpoPushToken);

export default router;