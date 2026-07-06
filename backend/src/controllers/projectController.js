// projectController.js
// Handles all project member management operations:
// - Get user's projects
// - Get project members
// - Get available users to add (same sub dept, not already member)
// - Add member to project (HOD only)
// - Remove member from project (HOD only)

import { prisma } from "../db/prisma.js";
import bcrypt from "bcryptjs";

// ─────────────────────────────────────────────
// GET /api/projects
// Protected — requires valid access token
// Returns all projects the logged-in user belongs to
// ─────────────────────────────────────────────
export const getMyProjects = async (req, res) => {
  try {
    const { user_id } = req.user;

    const projects = await prisma.project.findMany({
      where: {
        project_member: {
          some: { user_id },
        },
      },
      select: {
        project_id: true,
        project_name: true,
        hod_id: true,
        // Fetch HOD details
        users: {
          select: {
            id: true,
            name: true,
          },
        },
        // Fetch sub department name
        sub_department: {
          select: {
            sub_dept_id: true,
            sub_dept_name: true,
          },
        },
        // Count total members
        project_member: {
          select: { user_id: true },
        },
      },
    });

    // Reshape response — cleaner structure for frontend
    const result = projects.map((p) => ({
      project_id: p.project_id,
      project_name: p.project_name,
      sub_department: p.sub_department,
      hod: p.users,
      total_members: p.project_member.length,
      is_hod: p.hod_id === user_id, // flag so frontend knows if user is HOD
    }));

    return res.status(200).json({ projects: result });
  } catch (error) {
    console.error("Get my projects error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};

// ─────────────────────────────────────────────
// GET /api/projects/:id/members
// Protected — any project member can view
// Returns all members of a specific project
// ─────────────────────────────────────────────
export const getProjectMembers = async (req, res) => {
  try {
    const { user_id } = req.user;
    const project_id = parseInt(req.params.id);

    if (isNaN(project_id)) {
      return res.status(400).json({ message: "Invalid project ID." });
    }

    // Security check — only project members can view the member list
    const isMember = await prisma.project_member.findUnique({
      where: {
        user_id_project_id: { user_id, project_id },
      },
    });

    if (!isMember) {
      return res.status(403).json({ message: "You are not a member of this project." });
    }

    const members = await prisma.project_member.findMany({
      where: { project_id },
      include: {
        users: {
          select: {
            id: true,
            name: true,
            email: true,
            phone_no: true,
            posted_place: true,
            designation: {
              select: { designation_name: true },
            },
          },
        },
      },
    });

    // Fetch project to know who is HOD
    const project = await prisma.project.findUnique({
      where: { project_id },
      select: { hod_id: true },
    });

    // Reshape — flatten users and add is_hod flag
    const result = members.map((m) => ({
      id: m.users.id,
      name: m.users.name,
      email: m.users.email,
      phone_no: m.users.phone_no,
      posted_place: m.users.posted_place,
      designation: m.users.designation?.designation_name ?? null,
      is_hod: m.users.id === project.hod_id,
      is_self: m.users.id === user_id,
    }));

    return res.status(200).json({ members: result });
  } catch (error) {
    console.error("Get project members error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};

// ─────────────────────────────────────────────
// GET /api/projects/:id/available-users
// Protected — HOD only
// Returns users from same sub dept who are NOT already members
// This powers the "Add Member" screen
// ─────────────────────────────────────────────
export const getAvailableUsers = async (req, res) => {
  try {
    // req.project is already set by isHOD middleware
    const { project_id, sub_dept_id } = req.project;

    // Get IDs of existing project members
    // so we can exclude them from the available list
    const existingMembers = await prisma.project_member.findMany({
      where: { project_id },
      select: { user_id: true },
    });

    const existingMemberIds = existingMembers.map((m) => m.user_id);

    // Find all users from same sub department
    // who are NOT already members of this project or have NULL sub-dept id
    const availableUsers = await prisma.users.findMany({
      where: {
        // Include users from same sub dept OR users with no sub dept assigned
        // OR in Prisma = SQL WHERE (condition1 OR condition2)
        OR: [
          { sub_dept_id: sub_dept_id },  // same sub department
          { sub_dept_id: null },          // no sub department assigned
        ],
        id: { notIn: existingMemberIds },
      },
      select: {
        id: true,
        name: true,
        email: true,
        designation: {
          select: { designation_name: true },
        },
      },
    });

    return res.status(200).json({ users: availableUsers });
  } catch (error) {
    console.error("Get available users error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};

// ─────────────────────────────────────────────
// POST /api/projects/:id/members
// Protected — HOD only
// Body: { user_id }
// Adds a user to the project
// ─────────────────────────────────────────────
export const addMember = async (req, res) => {
  try {
    const { user_id: hodId } = req.user;
    const project_id = parseInt(req.params.id);
    const { user_id } = req.body;

    if (!user_id) {
      return res.status(400).json({ message: "user_id is required." });
    }

    // Check if user exists
    const user = await prisma.users.findUnique({
      where: { id: user_id },
      include: { designation: true },
    });

    if (!user) {
      return res.status(404).json({ message: "User not found." });
    }

    // Check if user belongs to same sub department as project
    // OR has no sub department assigned (sub_dept_id is null)
    // NULL sub_dept_id users can be added to any project
    if (user.sub_dept_id !== null && user.sub_dept_id !== req.project.sub_dept_id) {
      return res.status(400).json({
        message: "User does not belong to the same sub department as this project.",
      });
    }

    // Check if user is already a member
    // This handles the duplicate member case gracefully
    const alreadyMember = await prisma.project_member.findUnique({
      where: {
        user_id_project_id: { user_id, project_id },
      },
    });

    if (alreadyMember) {
      return res.status(409).json({
        message: `${user.name} is already a member of this project.`,
      });
    }

    // Add user to project
    await prisma.project_member.create({
      data: { user_id, project_id },
    });

    return res.status(201).json({
      message: `${user.name} has been added to the project successfully.`,
    });
  } catch (error) {
    console.error("Add member error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};

// ─────────────────────────────────────────────
// DELETE /api/projects/:id/members/:userId
// Protected — HOD only
// Removes a user from the project
// HOD cannot remove themselves
// ─────────────────────────────────────────────
export const removeMember = async (req, res) => {
  try {
    const { user_id: hodId } = req.user;
    const project_id = parseInt(req.params.id);
    const targetUserId = parseInt(req.params.userId);

    if (isNaN(targetUserId)) {
      return res.status(400).json({ message: "Invalid user ID." });
    }

    // HOD cannot remove themselves
    if (targetUserId === hodId) {
      return res.status(400).json({
        message: "You cannot remove yourself from the project.",
      });
    }

    // Check if target user is actually a member
    const member = await prisma.project_member.findUnique({
      where: {
        user_id_project_id: {
          user_id: targetUserId,
          project_id,
        },
      },
      include: {
        users: { select: { name: true } },
      },
    });

    if (!member) {
      return res.status(404).json({ message: "User is not a member of this project." });
    }

    // Remove member from project
    await prisma.project_member.delete({
      where: {
        user_id_project_id: {
          user_id: targetUserId,
          project_id,
        },
      },
    });

    return res.status(200).json({
      message: `${member.users.name} has been removed from the project successfully.`,
    });
  } catch (error) {
    console.error("Remove member error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};

// ─────────────────────────────────────────────
// POST /api/projects
// Protected — HOD only (checked by isAnyHOD middleware)
// Body: { project_name }
// Creates a new project under HOD's sub-department
// HOD is automatically set as hod_id and added as first member
// ─────────────────────────────────────────────
export const createProject = async (req, res) => {
  try {
    const { user_id } = req.user;
    const { project_name } = req.body;

    // req.hod_sub_dept_id is attached by isAnyHOD middleware
    const sub_dept_id = req.hod_sub_dept_id;

    // Validate project name
    if (!project_name || project_name.trim().length === 0) {
      return res.status(400).json({ message: "Project name is required." });
    }

    // Check if project name already exists
    // project_name has a unique constraint in schema
    const existingProject = await prisma.project.findFirst({
      where: {
        project_name: project_name.trim(),
      },
    });

    if (existingProject) {
      return res.status(409).json({
        message: "A project with this name already exists.",
      });
    }

    // Create project + add HOD as first member in a transaction
    // Transaction ensures both operations succeed or both fail
    const project = await prisma.$transaction(async (tx) => {

      // Step A — Create the project
      // HOD is automatically set as hod_id
      const newProject = await tx.project.create({
        data: {
          project_name: project_name.trim(),
          sub_dept_id,
          hod_id: user_id,
        },
      });

      // Step B — Add HOD as first member
      await tx.project_member.create({
        data: {
          project_id: newProject.project_id,
          user_id,
        },
      });

      return newProject;
    });

    return res.status(201).json({
      message: "Project created successfully.",
      project_id: project.project_id,
    });
  } catch (error) {
    console.error("Create project error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};

// ─────────────────────────────────────────────
// DELETE /api/projects/:id
// Protected — HOD only
// Deletes a project and all its members (cascade)
// HOD can only delete projects they own
// ─────────────────────────────────────────────
export const deleteProject = async (req, res) => {
  try {
    const { user_id } = req.user;
    const project_id = parseInt(req.params.id);

    if (isNaN(project_id)) {
      return res.status(400).json({ message: "Invalid project ID." });
    }

    // req.project is already attached by isHOD middleware
    // No need to fetch project again — isHOD already verified
    // that this user is the HOD of this project

    // Delete the project
    // project_member records are automatically deleted
    // because of onDelete: Cascade in schema
    await prisma.project.delete({
      where: { project_id },
    });

    return res.status(200).json({
      message: "Project deleted successfully.",
    });
  } catch (error) {
    console.error("Delete project error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};

// ─────────────────────────────────────────────
// POST /api/projects/users
// Protected — HOD only (checked by isAnyHOD middleware)
// Body: { name, email, designation_id, reporting_officer, sub_dept_id }
// Creates a new user account for a newly joined employee
// ─────────────────────────────────────────────
export const createUser = async (req, res) => {
  try {
    const { user_id } = req.user;
    const { name, email, designation_name, reporting_officer, use_hod_sub_dept } = req.body;

    if (!name || !email || !designation_name) {
      return res.status(400).json({
        message: "Name, email and designation are required.",
      });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ message: "Invalid email format." });
    }

    const existingUser = await prisma.users.findUnique({
      where: { email: email.trim().toLowerCase() },
    });

    if (existingUser) {
      return res.status(409).json({
        message: "A user with this email already exists.",
      });
    }

    // Find designation by name
    const designation = await prisma.designation.findFirst({
      where: { designation_name },
    });

    if (!designation) {
      return res.status(404).json({ message: "Invalid designation." });
    }

    const restrictedDesignations = ["Scientist-E", "Scientist-F", "Scientist-G"];
    if (restrictedDesignations.includes(designation.designation_name)) {
      return res.status(403).json({
        message: `HOD cannot create a user with designation ${designation.designation_name}.`,
      });
    }

    // Determine sub_dept_id
    // If use_hod_sub_dept is true → use HOD's sub_dept_id
    // If false → null
    // req.hod_sub_dept_id is attached by isAnyHOD middleware
    const sub_dept_id = use_hod_sub_dept ? req.hod_sub_dept_id : null;

    const hashedPassword = await bcrypt.hash("NIC@12345", 10);

    const newUser = await prisma.users.create({
      data: {
        name: name.trim(),
        email: email.trim().toLowerCase(),
        password: hashedPassword,
        designation_id: designation.designation_id,
        reporting_officer: reporting_officer ? parseInt(reporting_officer) : null,
        sub_dept_id,
        posted_place: "Raipur, Chhattisgarh",
      },
    });

    return res.status(201).json({
      message: `User created successfully.`,
      user_id: newUser.id,
      name: newUser.name,
      email: newUser.email,
    });
  } catch (error) {
    console.error("Create user error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};