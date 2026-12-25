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
