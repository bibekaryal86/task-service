# Task Service

The Task Service project consists of three main modules: **backend**, **common**, and **frontend**. Each module has a specific responsibility and is maintained within its respective directory.

## Project Modules

### Backend

- **Description:** Node.js API server consisting of separate `api` and `job` components.
- **Dependencies:** Uses libraries such as Express, Axios, Mongoose, PG and other packages for API development, database operations, and integrations.

### Frontend

- **Description:** React Single Page Application (SPA) that provides the user interface.
- **Dependencies:** Uses React, Material UI (MUI), Axios, and other frontend libraries to deliver a dynamic user experience.

### Common

- **Description:** Contains shared Data Transfer Objects (DTOs) used by both the frontend and backend modules.
- **Dependencies:** Uses TypeScript and Zod to define and export shared DTOs, ensuring type safety and consistency across the application.

## Getting Started

### 1. Install Dependencies

Install the project dependencies:

```bash
npm install
```

### 2. Start the Development Environment

Start the backend, frontend, and worker services concurrently:

```bash
npm run dev
```

### 3. Build the Project

Clean and build the common, backend, and frontend modules:

```bash
npm run build
```

### 4. Run Tests

Execute the frontend and backend test suites:

```bash
npm run test
```

### 5. Lint and Format Code

Check for linting issues and format the codebase:

```bash
npm run lint
npm run prettier:write
```

### 6. Prepare for Deployment

Prepare the project for deployment to Google Cloud Platform (GCP):

```bash
npm run gcp:prepare
```

### 6. Deployment to GCP

Deploy to Google Cloud Platform (GCP):

```bash
gcloud init
gcloud app deploy gcp/backend/app-api.yaml
gcloud app deploy gcp/backend/app-job.yaml
gcloud app deploy gcp/frontend/app.yaml
gcloud app deploy gcp/dispatch.yaml
```

## Scheduled Jobs

The worker runs these jobs on a schedule inside its own process (`backend/src/workers/job.definitions.ts`, times in UTC):

| Job | Schedule |
|---|---|
| `send-notifications` | Every 5 minutes, at :02, :07, ... |
| `generate-instances` | Every 5 minutes, at :00, :05, ... |
| `cleanup` | Every day at 03:34 |

The worker must stay up for the jobs to run, so `gcp/backend/app-job.yaml` keeps one instance running at all times.
`GET /job/v1/status` shows the last run of each job. `npm run dev` starts the worker and therefore the jobs; use `npm run dev:lite` to leave them out.

## Available Scripts

| Script | Description |
|---|---|
| `npm run dev` | Starts the backend, frontend, and worker services concurrently. |
| `npm run build` | Cleans and builds the common, backend, and frontend modules. |
| `npm run clean` | Removes build outputs from the common, backend, and frontend modules. |
| `npm run migrate:up` | Runs database migrations to update the database schema. |
| `npm run test` | Executes frontend and backend tests. |
| `npm run lint` | Checks the codebase for linting issues. |
| `npm run type-check` | Performs TypeScript type checking. |
| `npm run prettier:write` | Formats the codebase using Prettier. |
| `npm run gcp:prepare` | Prepares the project for deployment to Google Cloud Platform. |

## Development Tools

The project uses the following tools to maintain code quality, consistency, and reliability:

- **[Prettier](https://prettier.io/):** Automatically formats source code to maintain consistent styling.
- **[ESLint](https://eslint.org/):** Identifies potential issues and enforces coding standards and best practices.
- **[Vitest](https://vitest.dev/):** Provides the testing framework for frontend and backend tests.
- **TypeScript:** Provides static type checking and improves maintainability across the shared codebase.

## Project Structure

The project is organized into the following main directories:

```text
/
├── backend/
│   ├── api/
│   └── worker/
├── frontend/
└── common/
```

| Directory | Responsibility |
|---|---|
| `/backend` | Contains the Node.js API server and background worker components. |
| `/frontend` | Contains the React Single Page Application (SPA). |
| `/common` | Houses shared TypeScript DTOs and definitions used by the frontend and backend. |

### If running tests has issues:

source ~/.nvm/nvm.sh && nvm use 24 && npm run test:frontend -- Home.test.tsx 2>&1

## Alternative: Deploy the Jobs to a Separate GCP Project

This is **not** the current setup. Today the API, frontend and jobs all deploy to one project. Follow these steps only if
the jobs move to their own project:

| GCP project | Runs |
|---|---|
| `tasksvc` | API and frontend |
| `taskjobssvc` | Jobs (worker) |

Always pass `--project` in this setup. The frontend and the worker are both the `default` service of their project, so
deploying to the wrong project replaces the other app.

### 1. Create the Jobs Project

Create the `taskjobssvc` project in the GCP console and enable billing. Then create the App Engine app. Choose a region
close to the database, because it cannot be changed later:

```bash
gcloud services enable appengine.googleapis.com cloudbuild.googleapis.com --project=taskjobssvc
gcloud app create --project=taskjobssvc --region=us-west-2
```

### 2. Update the Configuration

In `gcp/backend/app-job.yaml`, rename the service, because the first service of a project must be `default`:

```yaml
service: default # was: job
```

In `gcp/dispatch.yaml`, remove this rule, because it cannot route to another project:

```yaml
  - url: "*/job/*"
    service: job
```

If the database restricts access by network, allow the new project as well.

### 3. Prepare for Deployment

```bash
npm run gcp:prepare
```

### 4. Deploy the Jobs

```bash
gcloud app deploy gcp/backend/app-job.yaml --project=taskjobssvc
```

### 5. Check the Jobs

Get the URL of the new app:

```bash
gcloud app browse --no-launch-browser --project=taskjobssvc
```

Open `/job/v1/tests/ping` on that URL. The response must contain `"isDbReady":true`. After about 10 minutes,
`/job/v1/status` (which needs the jobs credentials) should show new runs. If the old worker is still running, both share
the same job history, and the database lock keeps a job from running twice at once.

Point any external ping at the new URL. Once step 6 is done, the old `/job/...` URL returns the frontend page with a 200,
so check the response body and not just the status.

### 6. Deploy the API and Frontend, and Remove the Old Worker

Do this only after step 5 succeeds:

```bash
gcloud app deploy gcp/backend/app-api.yaml --project=tasksvc
gcloud app deploy gcp/frontend/app.yaml --project=tasksvc
gcloud app deploy gcp/dispatch.yaml --project=tasksvc
gcloud app services delete job --project=tasksvc
```

The last command stops the old worker, so it no longer uses instance hours. Skip it if the `job` service was never
deployed to `tasksvc`.
