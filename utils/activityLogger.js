import { getContainers } from "../config/db.js";
import { createDocumentId } from "./identity.js";

const MAX_ACTIVITY_ITEMS = 100;
const MAX_WRITE_ATTEMPTS = 3;

export const logActivity = async (userId, action) => {
  const { users } = getContainers();
  const userItem = users.item(userId, userId);

  for (let attempt = 0; attempt < MAX_WRITE_ATTEMPTS; attempt += 1) {
    const { resource: user, etag } = await userItem.read();
    if (!user) {
      const error = new Error("User record not found");
      error.statusCode = 404;
      throw error;
    }

    const activities = [
      {
        id: createDocumentId(),
        action,
        created_at: new Date().toISOString(),
      },
      ...(user.activities || []),
    ].slice(0, MAX_ACTIVITY_ITEMS);

    try {
      await userItem.replace(
        { ...user, activities },
        { accessCondition: { type: "IfMatch", condition: etag } }
      );
      return;
    } catch (error) {
      if (error.statusCode !== 412 || attempt === MAX_WRITE_ATTEMPTS - 1) {
        throw error;
      }
    }
  }
};
