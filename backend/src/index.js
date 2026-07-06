import dotenv from "dotenv";
import app from "./app.js";
import {prisma} from "./db/prisma.js";
import { startMeetingCron } from "./utils/meetingCron.js";

dotenv.config();

const PORT = process.env.PORT || 5000;

async function startServer() {
  try {
    await prisma.$connect();
    console.log("Database connected");

    // Start background cron job for meeting status + notifications
    startMeetingCron();

    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Failed to start server:", error);
    process.exit(1);
  }
}

startServer();