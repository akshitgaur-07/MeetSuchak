// generateTokens.js
// This utility file is responsible for creating 
// both access and refresh tokens using jsonwebtoken.
// Keeping token logic here avoids repetition across controllers.

import jwt from "jsonwebtoken";

/**
 * generateAccessToken
 * Creates a short-lived JWT (15 minutes) used for authenticating API requests.
 * Payload contains user_id, designation_id, can_create_meeting.
 */
export const generateAccessToken = (user) => {
  return jwt.sign(
    {
      user_id: user.id,
      designation_id: user.designation_id,
      can_create_meeting: user.designation?.can_create_meeting ?? false,
    },
    process.env.JWT_ACCESS_SECRET,
    { expiresIn: "15m" }
  );
};

/**
 * generateRefreshToken
 * Creates a long-lived JWT (90 days) used only to obtain new access tokens.
 * Payload is minimal — just user_id — because this token is also stored in DB.
 */
export const generateRefreshToken = (user) => {
  return jwt.sign(
    { user_id: user.id },
    process.env.JWT_REFRESH_SECRET,
    { expiresIn: "90d" }
  );
};