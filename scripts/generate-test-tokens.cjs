#!/usr/bin/env node

require("dotenv").config();
const jwt = require("jsonwebtoken");

const secret = process.env.JWT_SECRET || "change-me";
const issuer = process.env.JWT_ISSUER || "chat-template-service";
const audience = process.env.JWT_AUDIENCE || "chat-template-client";

function sign(userId, login, sId) {
  return jwt.sign(
    {
      user: {
        userId,
        login,
        sId
      }
    },
    secret,
    {
      issuer,
      audience,
      expiresIn: "1h"
    }
  );
}

const result = {
  user1: sign("1001", "user1", "sid-1001"),
  user2: sign("1002", "user2", "sid-1002"),
  user3: sign("1003", "user3", "sid-1003"),
  user4: sign("1004", "user4", "sid-1004")
};

process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
