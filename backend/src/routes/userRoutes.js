import express from "express";
import {
  searchUsersByName,
  getProjectMembers,
} from "../controllers/userController.js";
import authMiddleware from "../middlewares/authMiddleware.js";

const router = express.Router();

router.get("/search", authMiddleware, searchUsersByName);
router.get("/project-members", authMiddleware, getProjectMembers);

export default router;