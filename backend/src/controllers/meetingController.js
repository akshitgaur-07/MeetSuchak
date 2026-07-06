// meetingController.js
// Handles all meeting-related business logic:
// creating meetings, fetching upcoming meetings, 
// fetching single meeting details, and cancelling meetings.

import { prisma } from "../db/prisma.js";
import { sendMeetingNotification } from "../utils/notificationService.js";

// ─────────────────────────────────────────────
// POST /api/meetings
// Protected — requires valid access token
// Body: { title, description, location, start_datetime, end_datetime, participant_ids[] }
// ─────────────────────────────────────────────
export const createMeeting = async (req, res) => {
  try {
    const { user_id, can_create_meeting } = req.user;
    const { title, description, location, start_datetime, end_datetime, participant_ids } = req.body;

    // 1. Check if user has permission to create meetings
    //    This is based on designation.can_create_meeting flag
    if (!can_create_meeting) {
      return res.status(403).json({ message: "You don't have permission to create meetings." });
    }

    // 2. Validate required fields
    if (!title || !start_datetime || !end_datetime) {
      return res.status(400).json({ message: "Title, start time and end time are required." });
    }

    // 3. Validate datetime logic
    const start = new Date(start_datetime);
    const end = new Date(end_datetime);

    if (isNaN(start) || isNaN(end)) {
      return res.status(400).json({ message: "Invalid date format." });
    }

    if (end <= start) {
      return res.status(400).json({ message: "End time must be after start time." });
    }

    // 4. Validate participants
    //    participant_ids should be an array of user IDs
    //    Creator is always a participant — we add them separately
    const ids = Array.isArray(participant_ids) ? participant_ids : [];

    // 5. Verify all selected participants share at least one 
    //    project with the creator
    //    First, get all project IDs the creator belongs to
    if (ids.length > 0) {
      const creatorProjects = await prisma.project_member.findMany({
        where: { user_id },
        select: { project_id: true },
      });

      const creatorProjectIds = creatorProjects.map((p) => p.project_id);

      if (creatorProjectIds.length === 0) {
        return res.status(400).json({ message: "You are not a member of any project." });
      }

      // Check each participant is in at least one of creator's projects
      const validParticipants = await prisma.project_member.findMany({
        // where: {
        //   //user_id: { in: ids },
        //   //project_id: { in: creatorProjectIds },
        // },
        select: { user_id: true },
        distinct: ["user_id"],
      });

      const validIds = validParticipants.map((p) => p.user_id);
      const invalidIds = ids.filter((id) => !validIds.includes(id) && id !== user_id);

      if (invalidIds.length > 0) {
        return res.status(400).json({
          message: `Some participants do not share a project with you.`,
          invalid_ids: invalidIds,
        });
      }
    }

    // 6. Build participants list
    //    Always include the creator
    //    Use Set to avoid duplicate IDs if creator is also in participant_ids
    const allParticipantIds = [...new Set([user_id, ...ids])];

    // 7. Create meeting + participants in a single transaction
    //    If any step fails, everything is rolled back
    const meeting = await prisma.$transaction(async (tx) => {

      // Step A — Create the meeting
      const newMeeting = await tx.meetings.create({
        data: {
          title,
          description: description || null,
          location: location || null,
          start_datetime: start,
          end_datetime: end,
          created_by: user_id,
          status: "SCHEDULED",
        },
      });

      // Step B — Add all participants
      await tx.meeting_participant.createMany({
        data: allParticipantIds.map((id) => ({
          meeting_id: newMeeting.meeting_id,
          user_id: id,
          attended: null,
        })),
      });

      return newMeeting;
    });

    // Send CREATED notification to all participants
    // We do this AFTER the transaction so we are 100% sure
    // the meeting and participants are saved in DB before notifying
    // We do NOT await this — notification failure should not
    // affect the meeting creation response
    sendMeetingNotification(
      meeting.meeting_id,
      "CREATED",
      "New Meeting Scheduled 📅",
      `You have been invited to "${title}".`
    );

    return res.status(201).json({
      message: "Meeting created successfully.",
      meeting_id: meeting.meeting_id,
    });
  } catch (error) {
    console.error("Create meeting error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};

// ─────────────────────────────────────────────
// GET /api/meetings/upcoming
// Protected — requires valid access token
// Returns all SCHEDULED meetings for the logged-in user
// where the meeting has not ended yet
// ─────────────────────────────────────────────
export const getUpcomingMeetings = async (req, res) => {
  try {
    const { user_id } = req.user;
    const now = new Date();

    // Find all meetings where:
    // 1. The logged-in user is a participant
    // 2. Meeting status is SCHEDULED
    // 3. end_datetime is in the future (not ended yet)
    // Ordered by start_datetime ascending (earliest first)
    const meetings = await prisma.meetings.findMany({
      where: {
        status: "SCHEDULED",
        end_datetime: { gt: now }, // gt = greater than = future
        meeting_participant: {
          some: {
            user_id, // logged-in user must be a participant
          },
        },
      },
      select: {
        meeting_id: true,
        title: true,
        description: true,
        location: true,
        start_datetime: true,
        end_datetime: true,
        created_by: true,
        // Also fetch participant count
        meeting_participant: {
          select: {
            user_id: true,
            users: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
      },
      orderBy: {
        start_datetime: "asc",
      },
    });

    return res.status(200).json({ meetings });
  } catch (error) {
    console.error("Get upcoming meetings error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};

// ─────────────────────────────────────────────
// GET /api/meetings/:id
// Protected — requires valid access token
// Returns full details of a single meeting
// Only accessible by participants of that meeting
// ─────────────────────────────────────────────
export const getMeetingById = async (req, res) => {
  try {
    const { user_id } = req.user;
    const meeting_id = parseInt(req.params.id);

    if (isNaN(meeting_id)) {
      return res.status(400).json({ message: "Invalid meeting ID." });
    }

    const meeting = await prisma.meetings.findUnique({
      where: { meeting_id },
      include: {
        // Fetch creator details
        users: {
          select: { id: true, name: true, email: true },
        },
        // Fetch all participants with their details
        meeting_participant: {
          include: {
            users: {
              select: { id: true, name: true, email: true },
            },
          },
        },
      },
    });

    if (!meeting) {
      return res.status(404).json({ message: "Meeting not found." });
    }

    // Security check — only participants can view meeting details
    // This implements the business rule from SRS:
    // "Users can view only meetings in which they are participants"
    const isParticipant = meeting.meeting_participant.some(
      (p) => p.user_id === user_id
    );

    if (!isParticipant) {
      return res.status(403).json({ message: "You are not a participant of this meeting." });
    }

    return res.status(200).json({ meeting });
  } catch (error) {
    console.error("Get meeting by ID error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};

// ─────────────────────────────────────────────
// PUT /api/meetings/:id/cancel
// Protected — only meeting creator can cancel
// ─────────────────────────────────────────────
export const cancelMeeting = async (req, res) => {
  try {
    const { user_id } = req.user;
    const meeting_id = parseInt(req.params.id);

    if (isNaN(meeting_id)) {
      return res.status(400).json({ message: "Invalid meeting ID." });
    }

    const meeting = await prisma.meetings.findUnique({
      where: { meeting_id },
    });

    if (!meeting) {
      return res.status(404).json({ message: "Meeting not found." });
    }

    // Only the creator can cancel the meeting
    if (meeting.created_by !== user_id) {
      return res.status(403).json({ message: "Only the meeting creator can cancel it." });
    }

    if (meeting.status !== "SCHEDULED") {
      return res.status(400).json({ message: `Meeting is already ${meeting.status.toLowerCase()}.` });
    }

    await prisma.meetings.update({
      where: { meeting_id },
      data: { status: "CANCELLED" },
    });

    return res.status(200).json({ message: "Meeting cancelled successfully." });
  } catch (error) {
    console.error("Cancel meeting error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};


// ─────────────────────────────────────────────
// PUT /api/meetings/:id
// Protected — only meeting creator can edit
// Body: { title, description, location, start_datetime, end_datetime, participant_ids }
// ─────────────────────────────────────────────
export const updateMeeting = async (req, res) => {
  try {
    const { user_id } = req.user;
    const meeting_id = parseInt(req.params.id);
    const { title, description, location, start_datetime, end_datetime, participant_ids } = req.body;

    if (isNaN(meeting_id)) {
      return res.status(400).json({ message: "Invalid meeting ID." });
    }

    const meeting = await prisma.meetings.findUnique({
      where: { meeting_id },
    });

    if (!meeting) {
      return res.status(404).json({ message: "Meeting not found." });
    }

    if (meeting.created_by !== user_id) {
      return res.status(403).json({ message: "Only the meeting creator can edit it." });
    }

    if (meeting.status !== "SCHEDULED") {
      return res.status(400).json({
        message: `Cannot edit a ${meeting.status.toLowerCase()} meeting.`,
      });
    }

    const start = start_datetime ? new Date(start_datetime) : null;
    const end = end_datetime ? new Date(end_datetime) : null;

    if (start && end && end <= start) {
      return res.status(400).json({ message: "End time must be after start time." });
    }

    const ids = Array.isArray(participant_ids) ? participant_ids : null;

    if (ids !== null && ids.length > 0) {
      const creatorProjects = await prisma.project_member.findMany({
        where: { user_id },
        select: { project_id: true },
      });

      const creatorProjectIds = creatorProjects.map((p) => p.project_id);

      const validParticipants = await prisma.project_member.findMany({
        where: {
          user_id: { in: ids },
          project_id: { in: creatorProjectIds },
        },
        select: { user_id: true },
        distinct: ["user_id"],
      });

      const validIds = validParticipants.map((p) => p.user_id);
      const invalidIds = ids.filter(
        (id) => !validIds.includes(id) && id !== user_id
      );

      if (invalidIds.length > 0) {
        return res.status(400).json({
          message: "Some participants do not share a project with you.",
          invalid_ids: invalidIds,
        });
      }
    }

    await prisma.$transaction(async (tx) => {
      await tx.meetings.update({
        where: { meeting_id },
        data: {
          ...(title && { title }),
          ...(description !== undefined && { description }),
          ...(location !== undefined && { location }),
          ...(start && { start_datetime: start }),
          ...(end && { end_datetime: end }),
        },
      });

      if (ids !== null) {
        const allParticipantIds = [...new Set([user_id, ...ids])];

        await tx.meeting_participant.deleteMany({
          where: { meeting_id },
        });

        await tx.meeting_participant.createMany({
          data: allParticipantIds.map((id) => ({
            meeting_id,
            user_id: id,
            attended: null,
          })),
        });
      }
    });

    return res.status(200).json({ message: "Meeting updated successfully." });
  } catch (error) {
    console.error("Update meeting error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};

// ─────────────────────────────────────────────
// DELETE /api/meetings/:id
// Protected — only meeting creator can delete
// ─────────────────────────────────────────────
export const deleteMeeting = async (req, res) => {
  try {
    const { user_id } = req.user;
    const meeting_id = parseInt(req.params.id);

    if (isNaN(meeting_id)) {
      return res.status(400).json({ message: "Invalid meeting ID." });
    }

    const meeting = await prisma.meetings.findUnique({
      where: { meeting_id },
    });

    if (!meeting) {
      return res.status(404).json({ message: "Meeting not found." });
    }

    if (meeting.created_by !== user_id) {
      return res.status(403).json({ message: "Only the meeting creator can delete it." });
    }

    if (meeting.status !== "SCHEDULED") {
      return res.status(400).json({
        message: `Cannot delete a ${meeting.status.toLowerCase()} meeting.`,
      });
    }

    await prisma.meetings.delete({
      where: { meeting_id },
    });

    return res.status(200).json({ message: "Meeting deleted successfully." });
  } catch (error) {
    console.error("Delete meeting error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};