
const databaseUnavailableCodes = new Set([
  "08000",
  "08003",
  "08006",
  "57P01",
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
]);

export const notFoundHandler = (req, res) => {
  res.status(404).json({
    message: "API endpoint not found",
  });
};

export const errorHandler = (error, req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }

  const code = error.code;
  let status = 500;
  let message = "Internal server error";

  if (error.type === "entity.parse.failed") {
    status = 400;
    message = "Invalid JSON request body";
  } else if (error.type === "entity.too.large") {
    status = 413;
    message = "Request body is too large";
  } else if (code === "CORS_ORIGIN_NOT_ALLOWED") {
    status = 403;
    message = "Origin not allowed by CORS";
  } else if (code === "23505") {
    status = 409;
    message = "A resource with these details already exists";
  } else if (
    ["22P02", "22001", "22007", "22008", "23502", "23503", "23514"].includes(
      code
    )
  ) {
    status = 400;
    message = "Invalid resource data";
  } else if (databaseUnavailableCodes.has(code)) {
    status = 503;
    message = "Database is temporarily unavailable";
  }

  console.error("API request failed:", {
    status,
    code: code || "unknown",
  });

  res.status(status).json({ message });
};
