// reportController.js
// Handles the Reports tab functionality:
// 1. Get last 30 days completed meetings for logged-in user
// 2. Update conclusion (editable multiple times)
// 3. Mark attendance (one-time only)

import { prisma } from "../db/prisma.js";

// ─────────────────────────────────────────────
// GET /api/reports
// Protected — requires valid access token
// Returns last 30 days COMPLETED meetings
// where logged-in user is a participant
// ─────────────────────────────────────────────
export const getMyReports = async (req, res) => {
  try {
    const { user_id } = req.user;

    // Calculate date 30 days ago from now
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const meetings = await prisma.meetings.findMany({
      where: {
        status: "COMPLETED",
        // end_datetime must be within last 30 days
        end_datetime: {
          gte: thirtyDaysAgo, // gte = greater than or equal = after 30 days ago
        },
        // logged-in user must be a participant
        meeting_participant: {
          some: { user_id },
        },
      },
      select: {
        meeting_id: true,
        title: true,
        description: true,
        location: true,
        start_datetime: true,
        end_datetime: true,
        // Get only logged-in user's participation details
        // We don't want other participants' data
        meeting_participant: {
          where: { user_id },
          select: {
            attended: true,
            conclusion: true,
            concluded_at: true,
          },
        },
      },
      orderBy: {
        end_datetime: "desc", // most recent first
      },
    });

    // Reshape — flatten meeting_participant array
    // since we filtered for only one user, it will always have one element
    const result = meetings.map((meeting) => {
      const participation = meeting.meeting_participant[0];
      return {
        meeting_id: meeting.meeting_id,
        title: meeting.title,
        description: meeting.description,
        location: meeting.location,
        start_datetime: meeting.start_datetime,
        end_datetime: meeting.end_datetime,
        attended: participation?.attended ?? null,
        conclusion: participation?.conclusion ?? null,
        concluded_at: participation?.concluded_at ?? null,
      };
    });

    return res.status(200).json({ reports: result });
  } catch (error) {
    console.error("Get reports error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};

// ─────────────────────────────────────────────
// PUT /api/reports/:meetingId/conclude
// Protected — requires valid access token
// Updates the conclusion for a specific meeting
// Can be edited multiple times
// Body: { conclusion }
// ─────────────────────────────────────────────
export const updateConclusion = async (req, res) => {
  try {
    const { user_id } = req.user;
    const meeting_id = parseInt(req.params.meetingId);
    const { conclusion } = req.body;

    if (isNaN(meeting_id)) {
      return res.status(400).json({ message: "Invalid meeting ID." });
    }

    if (!conclusion || conclusion.trim().length === 0) {
      return res.status(400).json({ message: "Conclusion cannot be empty." });
    }

    // Check if meeting exists and is COMPLETED
    const meeting = await prisma.meetings.findUnique({
      where: { meeting_id },
      select: { status: true },
    });

    if (!meeting) {
      return res.status(404).json({ message: "Meeting not found." });
    }

    if (meeting.status !== "COMPLETED") {
      return res.status(400).json({
        message: "Conclusion can only be added to completed meetings.",
      });
    }

    // Check if user is a participant of this meeting
    const participant = await prisma.meeting_participant.findUnique({
      where: {
        meeting_id_user_id: { meeting_id, user_id },
      },
    });

    if (!participant) {
      return res.status(403).json({
        message: "You are not a participant of this meeting.",
      });
    }

    // Update conclusion
    // concluded_at is updated every time conclusion is edited
    // so we always know when it was last updated
    await prisma.meeting_participant.update({
      where: {
        meeting_id_user_id: { meeting_id, user_id },
      },
      data: {
        conclusion: conclusion.trim(),
        concluded_at: new Date(),
      },
    });

    return res.status(200).json({
      message: "Conclusion updated successfully.",
    });
  } catch (error) {
    console.error("Update conclusion error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};

// ─────────────────────────────────────────────
// PUT /api/reports/:meetingId/attendance
// Protected — requires valid access token
// Marks attendance for a specific meeting
// ONE TIME ONLY — cannot be changed once marked
// Body: { attended: true/false }
// ─────────────────────────────────────────────
export const markAttendance = async (req, res) => {
  try {
    const { user_id } = req.user;
    const meeting_id = parseInt(req.params.meetingId);
    const { attended } = req.body;

    if (isNaN(meeting_id)) {
      return res.status(400).json({ message: "Invalid meeting ID." });
    }

    // attended must be explicitly true or false
    // typeof check ensures "attended": null or missing field is rejected
    if (typeof attended !== "boolean") {
      return res.status(400).json({
        message: "Attended must be true or false.",
      });
    }

    // Check if meeting exists and is COMPLETED
    const meeting = await prisma.meetings.findUnique({
      where: { meeting_id },
      select: { status: true },
    });

    if (!meeting) {
      return res.status(404).json({ message: "Meeting not found." });
    }

    if (meeting.status !== "COMPLETED") {
      return res.status(400).json({
        message: "Attendance can only be marked for completed meetings.",
      });
    }

    // Check if user is a participant
    const participant = await prisma.meeting_participant.findUnique({
      where: {
        meeting_id_user_id: { meeting_id, user_id },
      },
    });

    if (!participant) {
      return res.status(403).json({
        message: "You are not a participant of this meeting.",
      });
    }

    // ONE TIME CHECK — if attended is already marked, reject the request
    // participant.attended is initialized as false on meeting creation
    // We use null check here — null means not yet marked, false/true means already marked
    if (participant.attended !== null) {
      return res.status(409).json({
        message: "Attendance already marked. It cannot be changed.",
      });
    }

    // Mark attendance
    await prisma.meeting_participant.update({
      where: {
        meeting_id_user_id: { meeting_id, user_id },
      },
      data: { attended },
    });

    return res.status(200).json({
      message: `Attendance marked as ${attended ? "present" : "absent"} successfully.`,
    });
  } catch (error) {
    console.error("Mark attendance error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};