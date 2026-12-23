# TaskFlow Cosmos DB backend

The API uses the existing `TaskFlowDB` database and its `Tasks`, `Users`, and
`Projects` containers. It does not create, migrate, or delete Cosmos DB
resources at startup.

## Cosmos document model

The existing partition keys are used as configured:

- `Tasks`: `/userId`
- `Users`: `/id`
- `Projects`: `/userId`

Tasks and projects store `userId` as the authenticated user's document ID;
task fields retain the frontend-compatible `project_id`, `due_date`, and
`created_at` names. Document IDs for tasks and projects are UUID strings.
Activity entries are stored newest-first in the owner's user document and
limited to 100 entries because no activity container is provisioned.

Cosmos does not provide a cross-partition unique constraint for email. New
users therefore use the SHA-256 digest of the normalized, lowercase email as
both `id` and the `/id` partition key. A single Cosmos `create` operation
rejects duplicate registrations atomically. This changes user IDs from the
PostgreSQL UUID model. Before serving existing data, existing user documents
must be re-created under their deterministic email IDs, and each task/project
must have its `/userId` partition value updated to the corresponding new user
ID; task and project document IDs can remain unchanged. The application
intentionally does not perform that data migration or fall back to a
cross-partition email scan. Back up and migrate existing data explicitly
before deployment if the containers are already populated.

## Local development

Install Node.js 20 LTS or later. Set local backend configuration in an
untracked `.env`; authenticate to Azure with `az login` or another credential
supported by `DefaultAzureCredential`, and grant that identity permission to
read the existing Key Vault secrets. Set `NODE_ENV=development` locally to use
`DefaultAzureCredential`. Key Vault remains the source of all Cosmos and JWT
secrets. No credentials belong in this repository.

```powershell
npm ci
npm test
npm run dev
```

The backend `.env.example` contains only bootstrap configuration. Set
`FRONTEND_URL` to the exact frontend origin (or a comma-separated list of
origins). Local development can use `http://localhost:5173`.

## Ubuntu VM deployment

Install Node.js 20 LTS, Git, and PM2 on the existing VM. Check out the
`cosmos-db-integration` branch, then configure the service environment with
`PORT=3000`, `NODE_ENV=production`,
`KEY_VAULT_URL=https://hashim-taskflow-kv.vault.azure.net/`, and the deployed
frontend's exact `FRONTEND_URL`. Do not put secret values in the environment:
the VM system-assigned managed identity retrieves them from Key Vault during
startup. Confirm that this identity can read all seven required secrets and
that the stored Cosmos key is valid. The application will not start if Key
Vault initialization fails.

```bash
npm ci --omit=dev
pm2 start npm --name taskflow-api -- start
pm2 save
pm2 startup
```

Configure Nginx to terminate HTTPS and proxy requests to `http://127.0.0.1:3000`.
Forward `Host`, `X-Real-IP`, `X-Forwarded-For`, and `X-Forwarded-Proto` headers.
The Express app trusts one proxy hop; do not expose port 3000 publicly. Restrict
inbound VM rules to the Nginx HTTPS port.

Example site configuration (use the certificate paths managed on the VM):

```nginx
server {
    listen 443 ssl;
    server_name api.example.com;

    ssl_certificate /etc/letsencrypt/live/api.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/api.example.com/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Check `GET /api/health` after deployment. It reports only backend status,
Cosmos connectivity, Key Vault initialization status, and environment; it
does not return configuration values or internal error details.

## Frontend deployment

In the [frontend repository](https://github.com/Muhammadhashim10/task-manager-frontend/tree/cosmos-db-integration), set
`VITE_API_BASE_URL=https://<your-api-origin>/api` when building. Run
`npm ci`, `npm run lint`, and `npm run build`; publish the generated `dist`
directory to the existing Azure Static Web App. Configure the backend
`FRONTEND_URL` to that site's exact origin. The Vite bundle contains only the
API URL, never Azure or JWT secrets.

For manual Azure Static Web Apps deployment, use the existing site's
deployment mechanism and its protected deployment token; do not commit that
token or add a new CI/CD workflow. See the
[frontend repository](https://github.com/Muhammadhashim10/task-manager-frontend/tree/cosmos-db-integration)
for the React source and deployment workflow.
