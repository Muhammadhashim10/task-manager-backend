
import pool from "../config/db.js";
import { logActivity } from "../utils/activityLogger.js";
import { withTransaction } from "../utils/withTransaction.js";
import { isObjectBody, isValidUUID } from "../utils/validation.js";

// =====================================
// GET ALL PROJECTS
// =====================================

export const getProjects = async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT * FROM projects
       WHERE user_id = $1
       ORDER BY created_at DESC`,
      [req.user.id]
    );

    res.status(200).json({
      projects: result.rows,
    });
  } catch (error) {
    next(error);
  }
};

// =====================================
// CREATE PROJECT
// =====================================

export const createProject = async (req, res, next) => {
  try {
    if (!isObjectBody(req.body)) {
      return res.status(400).json({
        message: "A valid project request body is required",
      });
    }

    const { name, description = "" } = req.body;

    if (
      typeof name !== "string" ||
      !name.trim() ||
      name.trim().length > 150
    ) {
      return res.status(400).json({
        message: "Valid project name is required",
      });
    }

    if (typeof description !== "string") {
      return res.status(400).json({
        message: "Invalid project description",
      });
    }

    const project = await withTransaction(async (client) => {
      const result = await client.query(
        `INSERT INTO projects (user_id, name, description)
         VALUES ($1, $2, $3)
         RETURNING *`,
        [req.user.id, name.trim(), description.trim()]
      );
      const createdProject = result.rows[0];

      await logActivity(
        req.user.id,
        `Project created: ${createdProject.name}`,
        client
      );
      return createdProject;
    });

    res.status(201).json({
      message: "Project created successfully",
      project,
    });
  } catch (error) {
    next(error);
  }
};

// =====================================
// UPDATE PROJECT
// =====================================

export const updateProject = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!isObjectBody(req.body)) {
      return res.status(400).json({
        message: "A valid project request body is required",
      });
    }

    const { name, description = "" } = req.body;

    if (!isValidUUID(id)) {
      return res.status(400).json({
        message: "Invalid project ID",
      });
    }

    if (
      typeof name !== "string" ||
      !name.trim() ||
      name.trim().length > 150
    ) {
      return res.status(400).json({
        message: "Valid project name is required",
      });
    }

    if (typeof description !== "string") {
      return res.status(400).json({
        message: "Invalid project description",
      });
    }

    const project = await withTransaction(async (client) => {
      const result = await client.query(
        `UPDATE projects
         SET name = $1, description = $2
         WHERE id = $3 AND user_id = $4
         RETURNING *`,
        [
          name.trim(),
          description.trim(),
          id,
          req.user.id,
        ]
      );

      if (result.rows.length === 0) {
        return null;
      }

      const updatedProject = result.rows[0];
      await logActivity(
        req.user.id,
        `Project updated: ${updatedProject.name}`,
        client
      );
      return updatedProject;
    });

    if (!project) {
      return res.status(404).json({
        message: "Project not found",
      });
    }

    res.status(200).json({
      message: "Project updated successfully",
      project,
    });
  } catch (error) {
    next(error);
  }
};

// =====================================
// DELETE PROJECT
// =====================================

export const deleteProject = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!isValidUUID(id)) {
      return res.status(400).json({
        message: "Invalid project ID",
      });
    }

    const project = await withTransaction(async (client) => {
      const result = await client.query(
        `DELETE FROM projects
         WHERE id = $1 AND user_id = $2
         RETURNING *`,
        [id, req.user.id]
      );

      if (result.rows.length === 0) {
        return null;
      }

      const deletedProject = result.rows[0];
      await logActivity(
        req.user.id,
        `Project deleted: ${deletedProject.name}`,
        client
      );
      return deletedProject;
    });

    if (!project) {
      return res.status(404).json({
        message: "Project not found",
      });
    }

    res.status(200).json({
      message: "Project deleted successfully",
    });
  } catch (error) {
    next(error);
  }
};
