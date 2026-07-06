// authController.js
// Contains all the business logic for authentication:
// login, token refresh, logout, and FCM token update.
// Controllers receive req/res and call services/DB — 
// they never contain raw SQL or Prisma directly in large apps,
// but for this scale, Prisma calls here is perfectly fine.

import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { prisma } from "../db/prisma.js";
import {
  generateAccessToken,
  generateRefreshToken,
} from "../utils/generateTokens.js";

// ─────────────────────────────────────────────
// POST /api/auth/login
// Body: { email, password, fcm_token (optional) }
// ─────────────────────────────────────────────
export const login = async (req, res) => {
  try {
    const { email, password, fcm_token } = req.body;

    // 1. Validate input — always check required fields first
    if (!email || !password) {
      return res.status(400).json({ message: "Email and password are required." });
    }

    // 2. Find user by email, also fetch designation for can_create_meeting
    //    `include` in Prisma is like a JOIN — it fetches related model data
    const user = await prisma.users.findUnique({
      where: { email },
      include: { designation: true },
    });

    if (!user) {
      // Use a generic message — never tell attacker "email not found"
      return res.status(401).json({ message: "Invalid email or password." });
    }  

    // 3. Compare password using bcrypt
    //    bcrypt.compare hashes the input and compares with stored hash
    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      return res.status(401).json({ message: "Invalid email or password." });
    }

    // 4. Generate tokens
    const accessToken = generateAccessToken(user);
    const refreshToken = generateRefreshToken(user);

    // 5. Store refresh token in DB
    //    expires_at = now + 90 days
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 90);

    await prisma.refresh_tokens.create({
      data: {
        user_id: user.id,
        token: refreshToken,
        expires_at: expiresAt,
      },
    });

    // 6. Update FCM token if provided
    //    FCM token is the device's push notification address
    //    It can change, so we update it on every login
    if (fcm_token) {
      await prisma.users.update({
        where: { id: user.id },
        data: { fcm_token },
      });
    }

    // 7. Return tokens + basic user info
    return res.status(200).json({
      message: "Login successful.",
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        designation_id: user.designation_id,
        can_create_meeting: user.designation?.can_create_meeting ?? false,
      },
    });
  } catch (error) {
    console.error("Login error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};

// ─────────────────────────────────────────────
// POST /api/auth/refresh
// Body: { refresh_token }
// Called by the mobile app silently when access token expires
// ─────────────────────────────────────────────
export const refresh = async (req, res) => {
  try {
    const { refresh_token } = req.body;

    if (!refresh_token) {
      return res.status(400).json({ message: "Refresh token is required." });
    }

    // 1. Verify the refresh token signature and expiry using JWT
    let decoded;
    try {
      decoded = jwt.verify(refresh_token, process.env.JWT_REFRESH_SECRET);
    } catch (err) {
      // This catches both expired and tampered tokens
      return res.status(401).json({ message: "Invalid or expired refresh token." });
    }

    // 2. Check if token exists in DB (not logged out)
    const storedToken = await prisma.refresh_tokens.findFirst({
      where: {
        token: refresh_token,
        user_id: decoded.user_id,
      },
    });

    if (!storedToken) {
      return res.status(401).json({ message: "Refresh token not found. Please login again." });
    }

    // 3. Check DB-level expiry as a second safety check
    if (new Date() > storedToken.expires_at) {
      await prisma.refresh_tokens.delete({ where: { id: storedToken.id } });
      return res.status(401).json({ message: "Refresh token expired. Please login again." });
    }

    // 4. Fetch fresh user data (designation may have changed)
    const user = await prisma.users.findUnique({
      where: { id: decoded.user_id },
      include: { designation: true },
    });

    if (!user) {
      return res.status(401).json({ message: "User not found." });
    }

    // 5. Issue new access token
    const newAccessToken = generateAccessToken(user);

    return res.status(200).json({
      accessToken: newAccessToken,
    });
  } catch (error) {
    console.error("Refresh error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};

// ─────────────────────────────────────────────
// POST /api/auth/logout
// Body: { refresh_token }
// Deletes the refresh token from DB — 
// even if attacker has the token, it won't work anymore
// ─────────────────────────────────────────────
export const logout = async (req, res) => {
  try {
    const { refresh_token } = req.body;

    if (!refresh_token) {
      return res.status(400).json({ message: "Refresh token is required." });
    }

    // Delete the specific refresh token from DB
    // deleteMany is used because findFirst+delete would need two queries
    await prisma.refresh_tokens.deleteMany({
      where: { token: refresh_token },
    });

    return res.status(200).json({ message: "Logged out successfully." });
  } catch (error) {
    console.error("Logout error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};

// ─────────────────────────────────────────────
// POST /api/auth/update-fcm-token
// Body: { fcm_token }
// Protected route — requires valid access token
// Called when the device generates a new FCM token
// ─────────────────────────────────────────────
export const updateFcmToken = async (req, res) => {
  try {
    const { fcm_token } = req.body;
    const user_id = req.user.user_id; // set by authMiddleware

    if (!fcm_token) {
      return res.status(400).json({ message: "FCM token is required." });
    }

    await prisma.users.update({
      where: { id: user_id },
      data: { fcm_token },
    });

    return res.status(200).json({ message: "FCM token updated successfully." });
  } catch (error) {
    console.error("FCM update error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};

// ─────────────────────────────────────────────
// PUT /api/auth/change-password
// Protected — requires valid access token
// Body: { current_password, new_password }
// ─────────────────────────────────────────────
export const changePassword = async (req, res) => {
  try {
    const { user_id } = req.user;
    const { current_password, new_password } = req.body;

    // 1. Validate input
    if (!current_password || !new_password) {
      return res.status(400).json({
        message: "Current password and new password are required.",
      });
    }

    // 2. New password minimum length check
    if (new_password.length < 6) {
      return res.status(400).json({
        message: "New password must be at least 6 characters.",
      });
    }

    // 3. Fetch user from DB
    const user = await prisma.users.findUnique({
      where: { id: user_id },
    });

    if (!user) {
      return res.status(404).json({ message: "User not found." });
    }

    // 4. Verify current password
    const isPasswordValid = await bcrypt.compare(
      current_password,
      user.password
    );

    if (!isPasswordValid) {
      return res.status(401).json({ message: "Current password is incorrect." });
    }

    // 5. Make sure new password is different from current
    const isSamePassword = await bcrypt.compare(new_password, user.password);
    if (isSamePassword) {
      return res.status(400).json({
        message: "New password must be different from current password.",
      });
    }

    // 6. Hash new password
    const hashedPassword = await bcrypt.hash(new_password, 10);

    // 7. Update password in DB
    await prisma.users.update({
      where: { id: user_id },
      data: { password: hashedPassword },
    });

    // 8. Delete all refresh tokens — force re-login on all devices
    // This is a security best practice — if password changed,
    // all existing sessions should be invalidated
    await prisma.refresh_tokens.deleteMany({
      where: { user_id },
    });

    return res.status(200).json({
      message: "Password changed successfully. Please login again.",
    });
  } catch (error) {
    console.error("Change password error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};