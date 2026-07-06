import express from "express";
import {
  createMeeting,
  getUpcomingMeetings,
  getMeetingById,
  cancelMeeting,
  updateMeeting,
  deleteMeeting,
} from "../controllers/meetingController.js";
import authMiddleware from "../middlewares/authMiddleware.js";

const router = express.Router();

router.post("/", authMiddleware, createMeeting);
router.get("/upcoming", authMiddleware, getUpcomingMeetings);
router.get("/:id", authMiddleware, getMeetingById);
router.put("/:id/cancel", authMiddleware, cancelMeeting);
router.put("/:id", authMiddleware, updateMeeting);      
router.delete("/:id", authMiddleware, deleteMeeting);  

export default router;