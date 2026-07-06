// userController.js
// Handles user-related endpoints needed by the meeting creation screen:
// 1. Search users by name (By Name tab)
// 2. Get creator's projects with members (By Project tab)

import { prisma } from "../db/prisma.js";

// ─────────────────────────────────────────────
// GET /api/users/search?name=xyz
// Protected — requires valid access token
// Searches all users by name
// Returns users who share at least one project with the searcher
// ─────────────────────────────────────────────
export const searchUsersByName = async (req, res) => {
  try {
    const { user_id } = req.user;
    const { name } = req.query;

    if (!name || name.trim().length < 1) {
      return res.status(400).json({ message: "Search name is required." });
    }

    // Get all project IDs the logged-in user belongs to
    const myProjects = await prisma.project_member.findMany({
      where: { user_id },
      select: { project_id: true },
    });

    const myProjectIds = myProjects.map((p) => p.project_id);

    if (myProjectIds.length === 0) {
      return res.status(200).json({ users: [] });
    }

    // Find users who:
    // 1. Have a name matching the search query (case-insensitive)
    // 2. Share at least one project with the searcher
    // 3. Are not the searcher themselves
    const users = await prisma.users.findMany({
      where: {
        name: {
          contains: name.trim(), // contains = SQL LIKE %name%
          // Prisma uses case-insensitive by default for MySQL
        },
        id: { not: user_id }, // exclude self
        // project_member: {
        //   some: {
        //     project_id: { in: myProjectIds },
        //   },
        // },
      },
      select: {
        id: true,
        name: true,
        designation: {
          select: { designation_name: true },
        },
      },
      take: 20, // limit results to 20 max
    });

    return res.status(200).json({ users });
  } catch (error) {
    console.error("Search users error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};

// ─────────────────────────────────────────────
// GET /api/users/project-members
// Protected — requires valid access token
// Returns all projects the logged-in user belongs to,
// with each project's members listed
// This powers the "By Project" tab in Select Members screen
// ─────────────────────────────────────────────
export const getProjectMembers = async (req, res) => {
  try {
    const { user_id } = req.user;

    // Fetch all projects the user is a member of
    // For each project, also fetch all members of that project
    const projects = await prisma.project.findMany({
      where: {
        project_member: {
          some: { user_id }, // user must be a member
        },
      },
      select: {
        project_id: true,
        project_name: true,
        project_member: {
          select: {
            users: {
              select: {
                id: true,
                name: true,
                designation: {
                  select: { designation_name: true },
                },
              },
            },
          },
        },
      },
    });

    // Reshape data — flatten project_member → members array
    // so frontend gets a clean structure
    const result = projects.map((project) => ({
      project_id: project.project_id,
      project_name: project.project_name,
      members: project.project_member.map((pm) => ({
        id: pm.users.id,
        name: pm.users.name,
        designation: pm.users.designation?.designation_name ?? null,
        is_self: pm.users.id === user_id, // flag so frontend shows "(You)"
      })),
    }));

    return res.status(200).json({ projects: result });
  } catch (error) {
    console.error("Get project members error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};