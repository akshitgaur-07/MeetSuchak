// notificationService.js
// Core notification utility for MeetSuchak.
// Responsibilities:
// 1. Send push notifications via Expo Push API
// 2. Log sent notifications in meeting_notification_log table

import { prisma } from "../db/prisma.js";

// Expo Push API endpoint
// This is a free service by Expo that delivers
// push notifications to Android and iOS devices
const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";

// ─────────────────────────────────────────────
// sendPushNotification()
// Sends push notification to multiple devices at once
// Uses Expo's batch API — all tokens in one request
//
// @param {string[]} expoPushTokens - array of Expo Push Tokens
// @param {string} title            - notification title
// @param {string} body             - notification message
// @param {object} data             - optional extra data sent with notification
// ─────────────────────────────────────────────
const sendPushNotification = async (expoPushTokens, title, body, data = {}) => {

  // Filter out null/undefined/empty tokens
  // Some users may not have granted notification permission
  // so their fcm_token would be null in DB
  const validTokens = expoPushTokens.filter(
    (token) => token && token.startsWith("ExponentPushToken")
  );

  if (validTokens.length === 0) {
    console.log("[NOTIFICATION] No valid Expo tokens found. Skipping.");
    return;
  }

  // Build messages array — one message per token
  // Expo accepts up to 100 messages in a single request
  const messages = validTokens.map((token) => ({
    to: token,
    sound: "default",   // plays default notification sound
    title,
    body,
    data,               // extra payload accessible in the app
  }));

  // Send to Expo Push API using built-in fetch (Node.js 18+)
  const response = await fetch(EXPO_PUSH_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      // Expo recommends this header for batch requests
      "Accept": "application/json",
    },
    body: JSON.stringify(messages),
  });

  const result = await response.json();

  // Log any failed tickets for debugging
  // A ticket with status "error" means that token is invalid
  if (result.data) {
    result.data.forEach((ticket, index) => {
      if (ticket.status === "error") {
        console.error(
          `[NOTIFICATION] Failed to send to token ${validTokens[index]}:`,
          ticket.message
        );
      }
    });
  }

  console.log(`[NOTIFICATION] Sent to ${validTokens.length} device(s).`);
};

// ─────────────────────────────────────────────
// sendMeetingNotification()
// High-level function used by controller and cron job
// Steps:
// 1. Fetch all participant tokens for the meeting
// 2. Check if this notification type was already sent (prevent duplicates)
// 3. Send push notification via Expo
// 4. Log it in meeting_notification_log
//
// @param {number} meetingId         - ID of the meeting
// @param {string} notificationType  - CREATED | REMINDER_8AM | REMINDER_1HR | STARTED
// @param {string} title             - notification title
// @param {string} body              - notification message
// ─────────────────────────────────────────────
export const sendMeetingNotification = async (
  meetingId,
  notificationType,
  title,
  body
) => {
  try {

    // Step 1 — Check if this notification was already sent
    // This prevents duplicate notifications if cron runs twice
    // or if there's any overlap
    const alreadySent = await prisma.meeting_notification_log.findFirst({
      where: {
        meeting_id: meetingId,
        notification_type: notificationType,
      },
    });

    if (alreadySent) {
      console.log(
        `[NOTIFICATION] ${notificationType} already sent for meeting ${meetingId}. Skipping.`
      );
      return;
    }

    // Step 2 — Fetch all participants of this meeting
    // along with their Expo Push Tokens
    const participants = await prisma.meeting_participant.findMany({
      where: { meeting_id: meetingId },
      include: {
        users: {
          select: { fcm_token: true, name: true },
        },
      },
    });

    // Extract tokens from participants
    const tokens = participants
      .map((p) => p.users.fcm_token)
      .filter(Boolean); // remove nulls

    // Step 3 — Send the push notification
    await sendPushNotification(tokens, title, body, {
      meeting_id: meetingId,
      type: notificationType,
    });

    // Step 4 — Log it in meeting_notification_log
    // This ensures we never send the same notification twice
    await prisma.meeting_notification_log.create({
      data: {
        meeting_id: meetingId,
        notification_type: notificationType,
      },
    });

    console.log(
      `[NOTIFICATION] ${notificationType} logged for meeting ${meetingId}.`
    );

  } catch (error) {
    console.error(
      `[NOTIFICATION] Error sending ${notificationType} for meeting ${meetingId}:`,
      error
    );
  }
};