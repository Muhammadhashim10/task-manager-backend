import pool from "../config/db.js";
import { logActivity } from "../utils/activityLogger.js";
import { withTransaction } from "../utils/withTransaction.js";
import { isObjectBody, isValidUUID } from "../utils/validation.js";

const priorities = new Set(["Low", "Medium", "High"]);
const statuses = new Set(["To Do", "In Progress", "Completed"]);

const hasField = (object, ...keys) =>
  keys.some((key) => Object.prototype.hasOwnProperty.call(object, key));

const getField = (object, ...keys) => {
  const key = keys.find((candidate) =>
    Object.prototype.hasOwnProperty.call(object, candidate)
  );
  return key === undefined ? undefined : object[key];
};

const isValidDate = (value) => {
  if (value === null || value === "") {
    return true;
  }

  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
};

export const getTasks = async (req, res, next) => {
  try {
    const { search } = req.query;
    const projectId = getField(req.query, "project_id", "projectId");
    const { status, priority } = req.query;

    if (
      search !== undefined &&
      (typeof search !== "string" || search.length > 200)
    ) {
      return res.status(400).json({
        message: "Search must be a string of at most 200 characters",
      });
    }

    if (projectId !== undefined && !isValidUUID(projectId)) {
      return res.status(400).json({
        message: "Invalid project ID",
      });
    }

    if (status !== undefined && !statuses.has(status)) {
      return res.status(400).json({
        message: "Invalid task status",
      });
    }

    if (priority !== undefined && !priorities.has(priority)) {
      return res.status(400).json({
        message: "Invalid task priority",
      });
    }

    const values = [req.user.id];
    const filters = ["p.user_id = $1"];

    if (search) {
      values.push(`%${search}%`);
      filters.push(`t.title ILIKE $${values.length}`);
    }
    if (projectId !== undefined) {
      values.push(projectId);
      filters.push(`t.project_id = $${values.length}`);
    }
    if (status !== undefined) {
      values.push(status);
      filters.push(`t.status = $${values.length}`);
    }
    if (priority !== undefined) {
      values.push(priority);
      filters.push(`t.priority = $${values.length}`);
    }

    const result = await pool.query(
      `SELECT t.*, p.name AS project_name
       FROM tasks t
       JOIN projects p ON p.id = t.project_id
       WHERE ${filters.join(" AND ")}
       ORDER BY t.due_date ASC NULLS LAST, t.created_at DESC`,
      values
    );

    res.status(200).json({
      tasks: result.rows,
    });
  } catch (error) {
    next(error);
  }
};

export const createTask = async (req, res, next) => {
  try {
    const body = req.body;
    if (!isObjectBody(body)) {
      return res.status(400).json({
        message: "A valid task request body is required",
      });
    }

    const projectId = getField(body, "project_id", "projectId");
    const { title, description = "" } = body;
    const priority = body.priority === undefined ? "Medium" : body.priority;
    const status = body.status === undefined ? "To Do" : body.status;
    const requestedDueDate = getField(body, "due_date", "dueDate");
    const dueDate =
      requestedDueDate === undefined || requestedDueDate === ""
        ? null
        : requestedDueDate;

    if (!isValidUUID(projectId)) {
      return res.status(400).json({
        message: "Valid project ID is required",
      });
    }
    if (
      typeof title !== "string" ||
      !title.trim() ||
      title.trim().length > 200
    ) {
      return res.status(400).json({
        message: "Valid task title is required",
      });
    }
    if (typeof description !== "string") {
      return res.status(400).json({
        message: "Invalid task description",
      });
    }
    if (!priorities.has(priority)) {
      return res.status(400).json({
        message: "Invalid task priority",
      });
    }
    if (!statuses.has(status)) {
      return res.status(400).json({
        message: "Invalid task status",
      });
    }
    if (!isValidDate(dueDate)) {
      return res.status(400).json({
        message: "Due date must be a valid YYYY-MM-DD date",
      });
    }

    const task = await withTransaction(async (client) => {
      const project = await client.query(
        `SELECT id FROM projects
         WHERE id = $1 AND user_id = $2
         FOR KEY SHARE`,
        [projectId, req.user.id]
      );

      if (project.rows.length === 0) {
        return null;
      }

      const result = await client.query(
        `INSERT INTO tasks
           (project_id, title, description, priority, status, due_date)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [
          projectId,
          title.trim(),
          description.trim(),
          priority,
          status,
          dueDate,
        ]
      );
      const createdTask = result.rows[0];

      await logActivity(
        req.user.id,
        `Task created: ${createdTask.title}`,
        client
      );
      return createdTask;
    });

    if (!task) {
      return res.status(404).json({
        message: "Project not found",
      });
    }

    res.status(201).json({
      message: "Task created successfully",
      task,
    });
  } catch (error) {
    next(error);
  }
};

export const updateTask = async (req, res, next) => {
  try {
    const { id } = req.params;
    const body = req.body;

    if (!isValidUUID(id)) {
      return res.status(400).json({
        message: "Invalid task ID",
      });
    }
    if (!isObjectBody(body)) {
      return res.status(400).json({
        message: "A valid task request body is required",
      });
    }

    const hasProjectId = hasField(body, "project_id", "projectId");
    const hasTitle = hasField(body, "title");
    const hasDescription = hasField(body, "description");
    const hasPriority = hasField(body, "priority");
    const hasStatus = hasField(body, "status");
    const hasDueDate = hasField(body, "due_date", "dueDate");
    const requestedProjectId = getField(body, "project_id", "projectId");
    const requestedDueDate = getField(body, "due_date", "dueDate");

    if (
      !hasProjectId &&
      !hasTitle &&
      !hasDescription &&
      !hasPriority &&
      !hasStatus &&
      !hasDueDate
    ) {
      return res.status(400).json({
        message: "At least one task field must be provided",
      });
    }

    if (
      hasProjectId &&
      !isValidUUID(requestedProjectId)
    ) {
      return res.status(400).json({
        message: "Invalid project ID",
      });
    }
    if (
      hasTitle &&
      (typeof body.title !== "string" ||
        !body.title.trim() ||
        body.title.trim().length > 200)
    ) {
      return res.status(400).json({
        message: "Valid task title is required",
      });
    }
    if (hasDescription && typeof body.description !== "string") {
      return res.status(400).json({
        message: "Invalid task description",
      });
    }
    if (hasPriority && !priorities.has(body.priority)) {
      return res.status(400).json({
        message: "Invalid task priority",
      });
    }
    if (hasStatus && !statuses.has(body.status)) {
      return res.status(400).json({
        message: "Invalid task status",
      });
    }
    if (hasDueDate && !isValidDate(requestedDueDate)) {
      return res.status(400).json({
        message: "Due date must be a valid YYYY-MM-DD date",
      });
    }

    const outcome = await withTransaction(async (client) => {
      const existingResult = await client.query(
        `SELECT t.*
         FROM tasks t
         JOIN projects p ON p.id = t.project_id
         WHERE t.id = $1 AND p.user_id = $2
         FOR UPDATE OF t`,
        [id, req.user.id]
      );

      if (existingResult.rows.length === 0) {
        return { error: "task" };
      }

      const existingTask = existingResult.rows[0];
      const projectId = hasProjectId
        ? requestedProjectId
        : existingTask.project_id;
      const projectResult = await client.query(
        `SELECT id FROM projects
         WHERE id = $1 AND user_id = $2
         FOR KEY SHARE`,
        [projectId, req.user.id]
      );

      if (projectResult.rows.length === 0) {
        return { error: "project" };
      }

      const dueDate = hasDueDate
        ? requestedDueDate || null
        : existingTask.due_date;
      const result = await client.query(
        `UPDATE tasks
         SET project_id = $1,
             title = $2,
             description = $3,
             priority = $4,
             status = $5,
             due_date = $6
         WHERE id = $7
         RETURNING *`,
        [
          projectId,
          hasTitle ? body.title.trim() : existingTask.title,
          hasDescription ? body.description.trim() : existingTask.description,
          hasPriority ? body.priority : existingTask.priority,
          hasStatus ? body.status : existingTask.status,
          dueDate,
          id,
        ]
      );
      const updatedTask = result.rows[0];

      await logActivity(
        req.user.id,
        `Task updated: ${updatedTask.title}`,
        client
      );
      return { task: updatedTask };
    });

    if (outcome.error === "task") {
      return res.status(404).json({
        message: "Task not found",
      });
    }
    if (outcome.error === "project") {
      return res.status(404).json({
        message: "Project not found",
      });
    }

    res.status(200).json({
      message: "Task updated successfully",
      task: outcome.task,
    });
  } catch (error) {
    next(error);
  }
};

export const deleteTask = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidUUID(id)) {
      return res.status(400).json({
        message: "Invalid task ID",
      });
    }

    const deletedTask = await withTransaction(async (client) => {
      const result = await client.query(
        `SELECT t.id, t.title
         FROM tasks t
         JOIN projects p ON p.id = t.project_id
         WHERE t.id = $1 AND p.user_id = $2
         FOR UPDATE OF t`,
        [id, req.user.id]
      );

      if (result.rows.length === 0) {
        return null;
      }

      const task = result.rows[0];
      await client.query("DELETE FROM tasks WHERE id = $1", [id]);
      await logActivity(req.user.id, `Task deleted: ${task.title}`, client);
      return task;
    });

    if (!deletedTask) {
      return res.status(404).json({
        message: "Task not found",
      });
    }

    res.status(200).json({
      message: "Task deleted successfully",
    });
  } catch (error) {
    next(error);
  }
};