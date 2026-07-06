import express from "express";
import {
  getMyProjects,
  getProjectMembers,
  getAvailableUsers,
  addMember,
  removeMember,
  createProject,
  deleteProject, 
  createUser,       
} from "../controllers/projectController.js";
import authMiddleware from "../middlewares/authMiddleware.js";
import isHOD from "../middlewares/isHOD.js";
import isAnyHOD from "../middlewares/isAnyHOD.js";  

const router = express.Router();

// Any project member can access these
router.get("/", authMiddleware, getMyProjects);
router.get("/:id/members", authMiddleware, getProjectMembers);

// HOD only — specific routes BEFORE /:id routes
router.post("/", authMiddleware, isAnyHOD, createProject);
router.post("/users", authMiddleware, isAnyHOD, createUser); 

// HOD only — existing project management
router.get("/:id/available-users", authMiddleware, isHOD, getAvailableUsers);
router.post("/:id/members", authMiddleware, isHOD, addMember);
router.delete("/:id/members/:userId", authMiddleware, isHOD, removeMember);
router.delete("/:id", authMiddleware, isHOD, deleteProject);

export default router;