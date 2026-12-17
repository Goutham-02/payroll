# Deployment Guide (Azure + Docker Hub + Neon)

Architecture:
- **Frontend**: Azure Static Web Apps (Free)
- **Backend API**: Azure Container Apps (Consumption, scaled to zero)
- **Container Registry**: Docker Hub (Free tier includes 1 private repo)
- **Database**: Neon PostgreSQL
- **CI/CD**: GitHub Actions (`.github/workflows/deploy-frontend.yml` and `.github/workflows/deploy-backend.yml`)

---

## 1. Docker Hub Setup

1. Log in to [hub.docker.com](https://hub.docker.com) → **Repositories** → **Create repository**.
   - **Name**: `payroll-api`
   - **Visibility**: **Private** (or **Public**)
2. Click your avatar (top right) → **Account settings** → **Personal access tokens** → **Generate new token**:
   - **Description**: `payroll-deploy`
   - **Access permissions**: **Read & Write**
   - Save the token for GitHub Secrets (`DOCKERHUB_TOKEN`) and Azure Container Apps.

---

## 2. GitHub Secrets & Variables

Open **GitHub → Settings → Secrets and variables → Actions** (`https://github.com/Goutham-02/payroll/settings/secrets/actions`).

### Secrets
| Name | Where to get it |
|---|---|
| `DOCKERHUB_USERNAME` | Your lowercase Docker Hub username |
| `DOCKERHUB_TOKEN` | Personal access token created in Step 1 |
| `DATABASE_URL` | Direct (non-pooler) Neon connection string from [console.neon.tech](https://console.neon.tech) |
| `AZURE_STATIC_WEB_APPS_API_TOKEN` | From Azure Static Web App → **Overview** → **Manage deployment token** (Step 4 below) |

### Variables
| Name | Value |
|---|---|
| `VITE_API_BASE_URL` | `https://<your-payroll-api-url>/api/v1` (from Step 3 below) |

---

## 3. Azure Portal Setup

### A. Resource Group
1. Search **Resource groups** → **Create**.
2. **Resource group**: `payroll-rg`
3. **Region**: pick one close to your Neon DB (e.g., `Central India`, `East US`, `Southeast Asia`).
4. **Review + create** → **Create**.

### B. Backend API (`payroll-api` on Azure Container Apps)
> Push to `main` (or trigger **Deploy Backend** in GitHub Actions) first so `<username>/payroll-api:latest` exists on Docker Hub before creating the Container App, or start with quickstart and switch the image afterward.

1. Search **Container Apps** → **Create** → **Container App**.
2. **Basics**:
   - **Resource group**: `payroll-rg`
   - **Container app name**: `payroll-api`
   - **Container Apps Environment**: default (Consumption)
3. **Container**:
   - Uncheck **Use quickstart image**
   - **Image source**: `Docker Hub or other registries`
   - **Image type**: `Private` (or `Public`)
   - **Registry login server**: `docker.io`
   - **Username / Password**: Docker Hub username & Personal Access Token
   - **Image and tag**: `<your-dockerhub-username>/payroll-api:latest`
4. **Ingress**:
   - **Ingress**: **Enabled**
   - **Ingress traffic**: **Accepting traffic from anywhere**
   - **Ingress type**: **HTTP**
   - **Target port**: `4000`
5. **Review + create** → **Create**.
6. Once created, open `payroll-api`:
   - **Overview**: copy the **Application Url** (use `https://<url>/api/v1` for GitHub Variable `VITE_API_BASE_URL`).
   - **Application → Scale → Edit and deploy**: set **Min replicas** = `0`, **Max replicas** = `1` → **Create**.

#### Backend Production Secrets & Environment Variables
Generate fresh production keys locally (do not reuse local `.env` keys):
```bash
node -e "import('node:crypto').then(c => {
  console.log('JWT_SECRET=' + c.randomBytes(32).toString('hex'));
  console.log('DATA_ENCRYPTION_KEY=' + c.randomBytes(32).toString('hex'));
  console.log('DATA_HASH_KEY=' + c.randomBytes(32).toString('hex'));
})"
```

In `payroll-api` in the Azure Portal:
1. **Settings → Secrets** → **Add** these 5 secrets:
   - `database-url`: Neon direct `DATABASE_URL`
   - `database-url-pooled`: Neon `DATABASE_URL_POOLED`
   - `jwt-secret`: generated `JWT_SECRET`
   - `data-encryption-key`: generated `DATA_ENCRYPTION_KEY`
   - `data-hash-key`: generated `DATA_HASH_KEY`
2. **Application → Containers → Edit and deploy** → select your container → **Environment variables** → **Add**:
   - `NODE_ENV` = `production`
   - `PORT` = `4000`
   - `LOG_LEVEL` = `info`
   - `COOKIE_SECURE` = `true`
   - `COOKIE_SAME_SITE` = `none` *(required because `.azurestaticapps.net` and `.azurecontainerapps.io` are cross-site)*
   - `CORS_ORIGINS` = `https://<your-swa-hostname>` *(no trailing slash)*
   - `DATABASE_URL` → Reference secret `database-url`
   - `DATABASE_URL_POOLED` → Reference secret `database-url-pooled`
   - `JWT_SECRET` → Reference secret `jwt-secret`
   - `DATA_ENCRYPTION_KEY` → Reference secret `data-encryption-key`
   - `DATA_HASH_KEY` → Reference secret `data-hash-key`
3. Click **Save** → **Create**.

### C. Frontend (`payroll-web` on Azure Static Web Apps)
1. Search **Static Web Apps** → **Create**.
2. **Resource group**: `payroll-rg`
3. **Name**: `payroll-web`
4. **Plan type**: **Free**
5. **Deployment details → Source**: **Other**
6. **Review + create** → **Create**.
7. Once created, open `payroll-web`:
   - **Overview**: copy the **URL** and set it in `payroll-api` `CORS_ORIGINS`.
   - Click **Manage deployment token** → copy it to GitHub Secret `AZURE_STATIC_WEB_APPS_API_TOKEN`.

---

## 4. Ongoing Deployments & Verification

### Deploying Updates
- **Frontend**: Pushing to `main` automatically builds `frontend/dist` (including `frontend/public/staticwebapp.config.json` for SPA routing) and deploys to Azure Static Web Apps.
- **Backend**: Pushing to `main` automatically runs `npm run db:migrate` against Neon and pushes `<username>/payroll-api:latest` to Docker Hub. Then open `payroll-api` in the Azure Portal → **Application → Revision management** → **Create new revision** (or **Edit and deploy → Create**) to pull the new `:latest` image.

### Smoke-Testing
1. **API Health**: Open `https://<your-payroll-api-url>/api/v1/health` → should return `{"success":true,"data":{"status":"ok",...}}`. *(First request after idle takes ~2–5 seconds while Container Apps and Neon wake from zero.)*
2. **Auth & CORS**: Open `https://<your-swa-url>` and log in.
3. **SPA Routing**: Refresh the browser on `/employees` or `/payroll` (should not 404).
4. **Logout**: Log out to verify cross-site cookies clear cleanly.
