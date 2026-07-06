import express from "express";
import authRoutes from "./routes/authRoutes.js";
import meetingRoutes from "./routes/meetingRoutes.js";
import userRoutes from "./routes/userRoutes.js";
import projectRoutes from "./routes/projectRoutes.js";
import reportRoutes from "./routes/reportRoutes.js";
import notificationRoutes from "./routes/notificationRoutes.js";

const app = express();

app.use(express.json());

app.get("/", (req, res) => {
  res.send("API is running...");
});

// Mount auth routes
// All routes in authRoutes.js will be prefixed with /api/auth
app.use("/api/auth", authRoutes);


app.use("/api/meetings", meetingRoutes);
app.use("/api/users", userRoutes);


app.use("/api/projects", projectRoutes);


app.use("/api/reports", reportRoutes);


app.use("/api/notifications", notificationRoutes);

export default app;