import express from "express";
import {
  getMyReports,
  updateConclusion,
  markAttendance,
} from "../controllers/reportController.js";
import authMiddleware from "../middlewares/authMiddleware.js";

const router = express.Router();

// All report routes are protected
router.get("/", authMiddleware, getMyReports);
router.put("/:meetingId/conclude", authMiddleware, updateConclusion);
router.put("/:meetingId/attendance", authMiddleware, markAttendance);

export default router;