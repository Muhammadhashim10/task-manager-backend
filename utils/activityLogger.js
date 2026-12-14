
import pool from "../config/db.js";

export const logActivity = async (userId, action, queryable = pool) => {
  await queryable.query(
    `INSERT INTO activity_logs (user_id, action)
     VALUES ($1, $2)`,
    [userId, action]
  );
};
