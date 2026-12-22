import { DefaultAzureCredential, ManagedIdentityCredential } from "@azure/identity";
import { SecretClient } from "@azure/keyvault-secrets";

const secretNames = [
  "COSMOS-ENDPOINT",
  "COSMOS-KEY",
  "COSMOS-DATABASE",
  "COSMOS-TASKS-CONTAINER",
  "COSMOS-USERS-CONTAINER",
  "COSMOS-PROJECTS-CONTAINER",
  "JWT-SECRET",
];

let secrets;

export const initializeSecrets = async () => {
  const vaultUrl = process.env.KEY_VAULT_URL;
  if (!vaultUrl) {
    throw new Error("KEY_VAULT_URL is required");
  }

  const credential =
    process.env.NODE_ENV === "production"
      ? new ManagedIdentityCredential()
      : new DefaultAzureCredential();
  const client = new SecretClient(vaultUrl, credential);

  try {
    const values = await Promise.all(
      secretNames.map(async (name) => {
        const secret = await client.getSecret(name);
        if (!secret.value) {
          throw new Error("A required Key Vault secret is empty");
        }
        return [name, secret.value];
      })
    );

    secrets = Object.fromEntries(values);
  } catch {
    throw new Error("Unable to initialize required Key Vault secrets");
  }
};

export const getSecret = (name) => {
  if (!secrets) {
    throw new Error("Key Vault configuration is not initialized");
  }
  return secrets[name];
};

export const isKeyVaultInitialized = () => Boolean(secrets);
