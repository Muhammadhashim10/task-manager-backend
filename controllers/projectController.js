import { getContainers } from "../config/db.js";
import { logActivity } from "../utils/activityLogger.js";
import { createDocumentId } from "../utils/identity.js";
import { isObjectBody, isValidUUID } from "../utils/validation.js";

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

export const getProjects = async (req, res, next) => {
  try {
    const { resources } = await getContainers().projects.items
      .query({
        query: "SELECT * FROM c WHERE c.userId = @userId",
        parameters: [{ name: "@userId", value: req.user.id }],
      }, { partitionKey: req.user.id })
      .fetchAll();

    resources.sort((a, b) => b.created_at.localeCompare(a.created_at));
    return res.status(200).json({ projects: resources });
  } catch (error) {
    return next(error);
  }
};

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
      return res.status(400).json({ message: "Valid project name is required" });
    }
    if (typeof description !== "string") {
      return res.status(400).json({ message: "Invalid project description" });
    }

    const project = {
      id: createDocumentId(),
      userId: req.user.id,
      name: name.trim(),
      description: description.trim(),
      created_at: new Date().toISOString(),
    };
    await getContainers().projects.items.create(project);
    await logActivity(req.user.id, `Project created: ${project.name}`);

    return res.status(201).json({
      message: "Project created successfully",
      project,
    });
  } catch (error) {
    return next(error);
  }
};

export const updateProject = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidUUID(id)) {
      return res.status(400).json({ message: "Invalid project ID" });
    }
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
      return res.status(400).json({ message: "Valid project name is required" });
    }
    if (typeof description !== "string") {
      return res.status(400).json({ message: "Invalid project description" });
    }

    const existing = await readProject(id, req.user.id);
    if (!existing) {
      return res.status(404).json({ message: "Project not found" });
    }

    const project = {
      ...existing,
      name: name.trim(),
      description: description.trim(),
    };
    await getContainers().projects.item(id, req.user.id).replace(project);
    await logActivity(req.user.id, `Project updated: ${project.name}`);

    return res.status(200).json({
      message: "Project updated successfully",
      project,
    });
  } catch (error) {
    return next(error);
  }
};

export const deleteProject = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidUUID(id)) {
      return res.status(400).json({ message: "Invalid project ID" });
    }

    const project = await readProject(id, req.user.id);
    if (!project) {
      return res.status(404).json({ message: "Project not found" });
    }

    const { tasks, projects } = getContainers();
    const { resources: projectTasks } = await tasks.items
      .query({
        query:
          "SELECT c.id FROM c WHERE c.userId = @userId AND c.project_id = @projectId",
        parameters: [
          { name: "@userId", value: req.user.id },
          { name: "@projectId", value: id },
        ],
      }, { partitionKey: req.user.id })
      .fetchAll();

    await Promise.all(
      projectTasks.map(({ id: taskId }) =>
        tasks.item(taskId, req.user.id).delete()
      )
    );
    await projects.item(id, req.user.id).delete();
    await logActivity(req.user.id, `Project deleted: ${project.name}`);

    return res.status(200).json({ message: "Project deleted successfully" });
  } catch (error) {
    return next(error);
  }
};
