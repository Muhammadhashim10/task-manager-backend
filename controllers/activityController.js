import pool from "../config/db.js";

export const getActivity = async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT id, action, created_at
       FROM activity_logs
       WHERE user_id = $1
       ORDER BY created_at DESC, id DESC`,
      [req.user.id]
    );

    res.status(200).json({
      activities: result.rows,
    });
  } catch (error) {
    next(error);
  }
};
