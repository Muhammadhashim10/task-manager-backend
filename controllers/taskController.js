import { getContainers } from "../config/db.js";
import { logActivity } from "../utils/activityLogger.js";
import { createDocumentId } from "../utils/identity.js";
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

const readTask = async (id, userId) => {
  try {
    const { resource } = await getContainers().tasks.item(id, userId).read();
    return resource;
  } catch (error) {
    if (error.statusCode === 404) {
      return null;
    }
    throw error;
  }
};

const readProject = async (id, userId) => {
  try {
    const { resource } = await getContainers().projects.item(id, userId).read();
    return resource;
  } catch (error) {
    if (error.statusCode === 404) {
      return null;
    }
    throw error;
  }
};

const withProjectName = async (task, userId) => {
  const project = await readProject(task.project_id, userId);
  return { ...task, project_name: project?.name || null };
};

const sortTasks = (tasks) =>
  tasks.sort((a, b) => {
    if (a.due_date && b.due_date && a.due_date !== b.due_date) {
      return a.due_date.localeCompare(b.due_date);
    }
    if (a.due_date && !b.due_date) return -1;
    if (!a.due_date && b.due_date) return 1;
    return b.created_at.localeCompare(a.created_at);
  });

export const getTasks = async (req, res, next) => {
  try {
    const { search, status, priority } = req.query;
    const projectId = getField(req.query, "project_id", "projectId");

    if (
      search !== undefined &&
      (typeof search !== "string" || search.length > 200)
    ) {
      return res.status(400).json({
        message: "Search must be a string of at most 200 characters",
      });
    }
    if (projectId !== undefined && !isValidUUID(projectId)) {
      return res.status(400).json({ message: "Invalid project ID" });
    }
    if (status !== undefined && !statuses.has(status)) {
      return res.status(400).json({ message: "Invalid task status" });
    }
    if (priority !== undefined && !priorities.has(priority)) {
      return res.status(400).json({ message: "Invalid task priority" });
    }

    const filters = ["c.userId = @userId"];
    const parameters = [{ name: "@userId", value: req.user.id }];
    if (search) {
      filters.push("CONTAINS(c.title, @search, true)");
      parameters.push({ name: "@search", value: search });
    }
    if (projectId !== undefined) {
      filters.push("c.project_id = @projectId");
      parameters.push({ name: "@projectId", value: projectId });
    }
    if (status !== undefined) {
      filters.push("c.status = @status");
      parameters.push({ name: "@status", value: status });
    }
    if (priority !== undefined) {
      filters.push("c.priority = @priority");
      parameters.push({ name: "@priority", value: priority });
    }

    const { resources } = await getContainers().tasks.items
      .query({
        query: `SELECT * FROM c WHERE ${filters.join(" AND ")}`,
        parameters,
      }, { partitionKey: req.user.id })
      .fetchAll();
    const { resources: projects } = await getContainers().projects.items
      .query({
        query: "SELECT c.id, c.name FROM c WHERE c.userId = @userId",
        parameters: [{ name: "@userId", value: req.user.id }],
      }, { partitionKey: req.user.id })
      .fetchAll();
    const projectNames = new Map(
      projects.map((project) => [project.id, project.name])
    );
    const tasks = resources.map((task) => ({
      ...task,
      project_name: projectNames.get(task.project_id) || null,
    }));

    return res.status(200).json({ tasks: sortTasks(tasks) });
  } catch (error) {
    return next(error);
  }
};

export const getTask = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidUUID(id)) {
      return res.status(400).json({ message: "Invalid task ID" });
    }

    const task = await readTask(id, req.user.id);
    if (!task) {
      return res.status(404).json({ message: "Task not found" });
    }

    return res.status(200).json({
      task: await withProjectName(task, req.user.id),
    });
  } catch (error) {
    return next(error);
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
      return res.status(400).json({ message: "Valid project ID is required" });
    }
    if (
      typeof title !== "string" ||
      !title.trim() ||
      title.trim().length > 200
    ) {
      return res.status(400).json({ message: "Valid task title is required" });
    }
    if (typeof description !== "string") {
      return res.status(400).json({ message: "Invalid task description" });
    }
    if (!priorities.has(priority)) {
      return res.status(400).json({ message: "Invalid task priority" });
    }
    if (!statuses.has(status)) {
      return res.status(400).json({ message: "Invalid task status" });
    }
    if (!isValidDate(dueDate)) {
      return res.status(400).json({
        message: "Due date must be a valid YYYY-MM-DD date",
      });
    }

    const project = await readProject(projectId, req.user.id);
    if (!project) {
      return res.status(404).json({ message: "Project not found" });
    }

    const task = {
      id: createDocumentId(),
      userId: req.user.id,
      project_id: projectId,
      title: title.trim(),
      description: description.trim(),
      priority,
      status,
      due_date: dueDate,
      created_at: new Date().toISOString(),
    };
    await getContainers().tasks.items.create(task);
    await logActivity(req.user.id, `Task created: ${task.title}`);

    return res.status(201).json({
      message: "Task created successfully",
      task: { ...task, project_name: project.name },
    });
  } catch (error) {
    return next(error);
  }
};

export const updateTask = async (req, res, next) => {
  try {
    const { id } = req.params;
    const body = req.body;
    if (!isValidUUID(id)) {
      return res.status(400).json({ message: "Invalid task ID" });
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
    if (hasProjectId && !isValidUUID(requestedProjectId)) {
      return res.status(400).json({ message: "Invalid project ID" });
    }
    if (
      hasTitle &&
      (typeof body.title !== "string" ||
        !body.title.trim() ||
        body.title.trim().length > 200)
    ) {
      return res.status(400).json({ message: "Valid task title is required" });
    }
    if (hasDescription && typeof body.description !== "string") {
      return res.status(400).json({ message: "Invalid task description" });
    }
    if (hasPriority && !priorities.has(body.priority)) {
      return res.status(400).json({ message: "Invalid task priority" });
    }
    if (hasStatus && !statuses.has(body.status)) {
      return res.status(400).json({ message: "Invalid task status" });
    }
    if (hasDueDate && !isValidDate(requestedDueDate)) {
      return res.status(400).json({
        message: "Due date must be a valid YYYY-MM-DD date",
      });
    }

    const existing = await readTask(id, req.user.id);
    if (!existing) {
      return res.status(404).json({ message: "Task not found" });
    }
    const projectId = hasProjectId ? requestedProjectId : existing.project_id;
    const project = await readProject(projectId, req.user.id);
    if (!project) {
      return res.status(404).json({ message: "Project not found" });
    }

    const task = {
      ...existing,
      project_id: projectId,
      title: hasTitle ? body.title.trim() : existing.title,
      description: hasDescription
        ? body.description.trim()
        : existing.description,
      priority: hasPriority ? body.priority : existing.priority,
      status: hasStatus ? body.status : existing.status,
      due_date: hasDueDate
        ? requestedDueDate || null
        : existing.due_date,
    };
    await getContainers().tasks.item(id, req.user.id).replace(task);
    await logActivity(req.user.id, `Task updated: ${task.title}`);

    return res.status(200).json({
      message: "Task updated successfully",
      task: { ...task, project_name: project.name },
    });
  } catch (error) {
    return next(error);
  }
};

export const deleteTask = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidUUID(id)) {
      return res.status(400).json({ message: "Invalid task ID" });
    }

    const task = await readTask(id, req.user.id);
    if (!task) {
      return res.status(404).json({ message: "Task not found" });
    }

    await getContainers().tasks.item(id, req.user.id).delete();
    await logActivity(req.user.id, `Task deleted: ${task.title}`);

    return res.status(200).json({ message: "Task deleted successfully" });
  } catch (error) {
    return next(error);
  }
};
