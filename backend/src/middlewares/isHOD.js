// isHOD.js
// This middleware checks if the logged-in user is the HOD
// of the project they are trying to manage.
// It runs AFTER authMiddleware — so req.user is already set.
//
// Usage on routes:
// router.post('/:id/members', authMiddleware, isHOD, addMember)

import { prisma } from "../db/prisma.js";

const isHOD = async (req, res, next) => {
  try {
    const { user_id } = req.user;
    const project_id = parseInt(req.params.id);

    if (isNaN(project_id)) {
      return res.status(400).json({ message: "Invalid project ID." });
    }

    // Fetch the project and check if logged-in user is the HOD
    const project = await prisma.project.findUnique({
      where: { project_id },
    });

    if (!project) {
      return res.status(404).json({ message: "Project not found." });
    }

    // Compare HOD id with logged-in user id
    if (project.hod_id !== user_id) {
      return res.status(403).json({ message: "Only the HOD can perform this action." });
    }

    // Attach project to req so controller doesn't need to fetch it again
    req.project = project;

    next();
  } catch (error) {
    console.error("isHOD middleware error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};

export default isHOD;