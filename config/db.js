import { CosmosClient } from "@azure/cosmos";
import { getSecret } from "./secrets.js";

let client;
let database;
let containers;

export const initializeDatabase = () => {
  client = new CosmosClient({
    endpoint: getSecret("COSMOS-ENDPOINT"),
    key: getSecret("COSMOS-KEY"),
  });
  database = client.database(getSecret("COSMOS-DATABASE"));
  containers = {
    tasks: database.container(getSecret("COSMOS-TASKS-CONTAINER")),
    users: database.container(getSecret("COSMOS-USERS-CONTAINER")),
    projects: database.container(getSecret("COSMOS-PROJECTS-CONTAINER")),
  };
};

export const getContainers = () => {
  if (!containers) {
    throw new Error("Cosmos DB is not initialized");
  }
  return containers;
};

export const checkCosmosConnection = async () => {
  if (!database) {
    return false;
  }

  await database.read();
  return true;
};
