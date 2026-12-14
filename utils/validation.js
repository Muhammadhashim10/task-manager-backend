const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isValidUUID = (value) =>
  typeof value === "string" && uuidPattern.test(value);

export const isObjectBody = (body) =>
  body !== null && typeof body === "object" && !Array.isArray(body);
