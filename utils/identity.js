import { createHash, randomUUID } from "node:crypto";

export const getUserDocumentId = (email) =>
  createHash("sha256")
    .update(email.trim().toLowerCase())
    .digest("hex");

export const createDocumentId = () => randomUUID();
