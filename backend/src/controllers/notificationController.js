// notificationController.js
// Handles saving/updating the Expo Push Token for a user
// This is called by the app on every launch to keep
// the token fresh in the database

import { prisma } from "../db/prisma.js";

// ─────────────────────────────────────────────
// POST /api/notifications/token
// Protected — requires valid access token
// Body: { expo_push_token }
// ─────────────────────────────────────────────
export const saveExpoPushToken = async (req, res) => {
  try {
    const { user_id } = req.user;
    const { expo_push_token } = req.body;

    // Validate token format
    // All valid Expo tokens start with "ExponentPushToken"
    if (!expo_push_token || !expo_push_token.startsWith("ExponentPushToken")) {
      return res.status(400).json({ message: "Invalid Expo Push Token." });
    }

    // Update the user's fcm_token in DB
    // We use update instead of create because user already exists
    await prisma.users.update({
      where: { id: user_id },
      data: { fcm_token: expo_push_token },
    });

    return res.status(200).json({ message: "Push token saved successfully." });
  } catch (error) {
    console.error("Save push token error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};