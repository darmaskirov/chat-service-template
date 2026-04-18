export const wsEventNames = {
  auth: "auth",
  conversationJoin: "conversation:join",
  messageSend: "message:send",
  conversationRead: "conversation:read",
  typingStart: "typing:start",
  typingStop: "typing:stop"
} as const;
