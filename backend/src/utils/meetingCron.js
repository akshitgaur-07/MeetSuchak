// meetingCron.js
// Merged background job that runs every minute.
// Responsibilities:
// 1. Mark meetings as COMPLETED if end_datetime has passed
// 2. Send STARTED notification at exact meeting start time
// 3. Send REMINDER_1HR notification 1 hour before meeting
// 4. Send REMINDER_8AM notification at 8:00 AM on meeting day

import cron from "node-cron";
import { prisma } from "../db/prisma.js";
import { sendMeetingNotification } from "./notificationService.js";

// ─────────────────────────────────────────────
// isWithinCurrentMinute()
// Checks if a given datetime falls within the current minute window
// 
// Why we need this:
// Cron fires every minute but DB times can have seconds.
// Example: cron fires at 11:00:00, meeting starts at 11:00:30
// An exact match would miss it — a 1 minute window catches it.
//
// @param {Date} targetTime - the time to check
// @param {Date} now        - current time
// @returns {boolean}
// ─────────────────────────────────────────────
const isWithinCurrentMinute = (targetTime, now) => {
  const oneMinuteLater = new Date(now.getTime() + 60 * 1000);
  return targetTime >= now && targetTime < oneMinuteLater;
};

export const startMeetingCron = () => {

  // Runs every minute
  // Cron expression: * * * * *
  cron.schedule("* * * * *", async () => {
    try {
      const now = new Date();

      // ─────────────────────────────────────────
      // JOB 1 — Mark ended meetings as COMPLETED
      // Finds all SCHEDULED meetings whose end_datetime
      // has already passed and marks them COMPLETED
      // ─────────────────────────────────────────
      const updated = await prisma.meetings.updateMany({
        where: {
          status: "SCHEDULED",
          end_datetime: { lt: now },
        },
        data: { status: "COMPLETED" },
      });

      if (updated.count > 0) {
        console.log(`[CRON] ${updated.count} meeting(s) marked as COMPLETED.`);
      }

      // ─────────────────────────────────────────
      // JOB 2 — Fetch all upcoming SCHEDULED meetings
      // for notification triggers
      // We only care about meetings that:
      // 1. Are still SCHEDULED
      // 2. Have not started yet OR just started (within last minute)
      // ─────────────────────────────────────────
      const upcomingMeetings = await prisma.meetings.findMany({
        where: {
          status: "SCHEDULED",
          // Only fetch meetings that start within next 24 hours
          // No need to load all future meetings every minute
          // This keeps the query efficient
          start_datetime: {
            gte: now,
            lte: new Date(now.getTime() + 24 * 60 * 60 * 1000),
          },
        },
        select: {
          meeting_id: true,
          title: true,
          start_datetime: true,
          location: true,
        },
      });

      // Loop through each upcoming meeting
      // and check which notifications need to be sent
      for (const meeting of upcomingMeetings) {
        const { meeting_id, title, start_datetime, location } = meeting;
        const locationText = location ? ` at ${location}` : "";

        // ── Trigger 1: STARTED ──────────────────
        // Send when current time matches meeting start time
        // Check within 1 minute window
        if (isWithinCurrentMinute(start_datetime, now)) {
          await sendMeetingNotification(
            meeting_id,
            "STARTED",
            "Meeting Started 🚀",
            `"${title}" has started${locationText}. Please join now.`
          );
        }

        // ── Trigger 2: REMINDER_1HR ─────────────
        // Send 1 hour before meeting starts
        // Calculate what time is 1 hour before start
        const oneHourBefore = new Date(
          start_datetime.getTime() - 60 * 60 * 1000
        );

        if (isWithinCurrentMinute(oneHourBefore, now)) {
          await sendMeetingNotification(
            meeting_id,
            "REMINDER_1HR",
            "Meeting in 1 Hour ⏰",
            `"${title}" starts at ${start_datetime.toLocaleTimeString("en-IN", {
              hour: "2-digit",
              minute: "2-digit",
            })}${locationText}.`
          );
        }

        // ── Trigger 3: REMINDER_8AM ─────────────
        // Send at 8:00 AM on the day of the meeting
        // Conditions:
        // 1. Current hour is 8 and current minute is 0
        // 2. Meeting is scheduled for today (same date)
        const isEightAM = now.getHours() === 8 && now.getMinutes() === 0;

        const isMeetingToday =
          start_datetime.getFullYear() === now.getFullYear() &&
          start_datetime.getMonth() === now.getMonth() &&
          start_datetime.getDate() === now.getDate();

        if (isEightAM && isMeetingToday) {
          await sendMeetingNotification(
            meeting_id,
            "REMINDER_8AM",
            "Meeting Today 📅",
            `Reminder: "${title}" is scheduled today at ${start_datetime.toLocaleTimeString("en-IN", {
              hour: "2-digit",
              minute: "2-digit",
            })}${locationText}.`
          );
        }
      }
    } catch (error) {
      console.error("[CRON] Error in meeting cron job:", error);
    }
  });

  console.log("[CRON] Meeting cron job started.");
};