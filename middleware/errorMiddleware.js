
const serviceUnavailableCodes = new Set([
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
  } else if (code === "COSMOS_CONFLICT") {
    status = 409;
    message = "A resource with these details already exists";
  } else if (error.statusCode === 409) {
    status = 409;
    message = "A resource with these details already exists";
  } else if (error.statusCode === 412) {
    status = 409;
    message = "The resource was changed by another request";
  } else if (
    error.statusCode === 429 ||
    error.statusCode >= 500 ||
    serviceUnavailableCodes.has(code)
  ) {
    status = 503;
    message = "A required service is temporarily unavailable";
  } else if (error.statusCode === 404) {
    status = 404;
    message = "Resource not found";
  }

  console.error("API request failed:", {
    status,
    code: code || "unknown",
  });

  res.status(status).json({ message });
};
