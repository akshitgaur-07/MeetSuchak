// isAnyHOD.js
// Checks if the logged-in user is an HOD of at least one project.
// Used for routes where a project ID doesn't exist yet
// (e.g. creating a new project).
//
// Runs AFTER authMiddleware — req.user is already set.
//
// Why separate from isHOD.js?
// isHOD.js checks HOD of a SPECIFIC project (needs req.params.id)
// isAnyHOD.js checks HOD of ANY project (no project ID needed)

import { prisma } from "../db/prisma.js";

const isAnyHOD = async (req, res, next) => {
  try {
    const { user_id } = req.user;

    // findFirst is more efficient than findMany here
    // We just need to know IF one exists, not fetch all
    const hodProject = await prisma.project.findFirst({
      where: { hod_id: user_id },
      select: {
        project_id: true,
        sub_dept_id: true,
      },
    });

    if (!hodProject) {
      return res.status(403).json({
        message: "Only HODs can perform this action.",
      });
    }

    // Attach sub_dept_id to req so createProject controller
    // knows which sub-department this HOD belongs to
    req.hod_sub_dept_id = hodProject.sub_dept_id;

    next();
  } catch (error) {
    console.error("isAnyHOD middleware error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};

export default isAnyHOD;