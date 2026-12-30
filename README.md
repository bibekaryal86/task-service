# Task Service

A web app for planning recurring tasks and chores and sharing them between members. Each task repeats on its own
schedule, can have a checklist, and can send email reminders before it is due, or one daily email with what is due.

- **[Overview](#overview)**
- **[Getting started](#getting-started)**
- **[Configuration](#configuration)**
- **[How it works](#how-it-works)**
- **[API](#api)**
- **[Scheduled jobs](#scheduled-jobs)**
- **[Database](#database)**
- **[Testing](#testing)**
- **[GitHub workflows](#github-workflows)**
- **[Deployment](#deployment)**
- **[Scripts](#scripts)**

## Overview

This is an npm workspaces monorepo. It runs as three processes that share one PostgreSQL database and one set of types:

| Part | What it is | Local port |
|---|---|---|
| Frontend (`frontend/`) | React single page app | 7301 |
| API (`backend/src/server.ts`) | Express REST API, also forwards sign-in requests to the auth service | 7401 |
| Worker (`backend/src/worker.ts`) | Runs the [scheduled jobs](#scheduled-jobs), with a small status API | 7402 |
| Common (`common/`) | Zod schemas, DTO types and permission names used by all of the above | |

```mermaid
flowchart LR
  Browser -->|"/api"| API
  Browser -->|"/auth/api"| API
  API -->|"proxy, validate tokens"| Auth["Auth service (external)"]
  API --> DB[(PostgreSQL)]
  Worker --> DB
  API -->|"manual reminders"| Email["Notification service (external)"]
  Worker -->|"automatic reminders, job alerts"| Email
```

**Main libraries**

- **Backend:** Express 5, Drizzle ORM, node-pg-migrate, node-cron, Luxon, Pino
- **Frontend:** React 19, MUI 9, TanStack Query, Zustand, React Router, Vite
- **Both:** TypeScript, Zod, Axios

**Pages**

| Path | Page |
|---|---|
| `/` | Sign in |
| `/home` | What is overdue, due today, due in the next 7 days, and done this week |
| `/tasks` | All tasks, with filters; create and edit them here |
| `/calendar` | A month of task instances, as a calendar or a list |
| `/logs` | Notification logs (work in progress) |
| `/members` | The people tasks can be assigned to |

**Where things are**

```text
backend/
├── migrations/          SQL migrations
├── src/
│   ├── api/             One folder per resource: router, controller, service, repository, mapper
│   ├── domain/          Rules that span resources, such as creating the next instance of a task
│   ├── notifications/   When reminders and daily emails are due, and sending them
│   ├── workers/         Job schedule, runner and the jobs themselves
│   ├── middleware/      Authentication, auth proxy, logging, errors
│   └── config/          Environment variables, caches
└── test/                Integration tests, and the server for the browser tests (test/e2e)
common/src/dto/          Schemas and types shared by backend and frontend
frontend/
├── src/
│   ├── pages/           One folder per page, with its tests
│   ├── queries/         TanStack Query hooks
│   ├── services/        API calls
│   ├── actions/         What users can do with a task, including messages and undo
│   └── stores/          Zustand stores: session, theme, alerts and so on
└── tests/e2e/           Browser tests (Playwright)
gcp/                     App Engine configuration
```

## Getting started

You need:

- Node.js 24
- A PostgreSQL database in which the `citext` extension can be created
- Access to the auth service, with an app ID and an account to sign in with

**1. Install.** This also builds `common`, which the other two depend on.

```bash
npm install
```

**2. Configure.** Copy the examples and fill them in, see [Configuration](#configuration).

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

**3. Create the tables** in the sandbox database. The schema in `PGSCHEMA_SANDBOX` must already exist.

```bash
npm run migrate:up
```

**4. Start** the frontend, API and worker, then open <http://localhost:7301>.

```bash
npm run dev
```

Good to know:

- `npm run dev` includes the worker, so the jobs run against your sandbox database. Use `npm run dev:lite` to leave it out.
- Reminders and daily emails are never sent in development, only written to the log. Job alerts are sent there too, to
  `JOB_ALERT_EMAIL`.
- After changing anything in `common/src`, run `npm run build:common`, or keep `npm run dev:common` running.
- To be assigned tasks, you need a member with the same email address as your account.

## Configuration

Settings are checked at startup by `backend/src/config/env.ts`. If something is missing or invalid, the process prints what is wrong
and stops. Never commit real values.

**`backend/.env`**

| Variable | Description |
|---|---|
| `PORT1`, `PORT2` | Ports of the API (7401) and the worker (7402). App Engine's own `PORT` wins over both. |
| `AUTH_API_BASE_URL` | URL of the auth service |
| `AUTHSVC_BASIC_USER`, `AUTHSVC_BASIC_PWD` | Credentials for reading the user list from the auth service |
| `AUTH_CACHE_TTL_MS` | How long a validated token is remembered. Default 30000. |
| `VITE_TSKSVC_APPID` | ID of this app in the auth service. Must be the same as in the frontend. |
| `NOTIFICATION_API_URL` | URL of the notification (email) service |
| `NOTIFICATIONSVCSVC_BASIC_USER`, `NOTIFICATIONSVCSVC_BASIC_PWD` | Its credentials |
| `NOTIFICATIONS_ENABLED` | `false` turns off the `send-notifications` job, and only logs reminders sent by hand. Default `true`, but only production ever sends. Job alerts do not depend on it. |
| `USE_DIGEST_NOTIFICATION` | `true` sends one daily email per member, `false` a reminder per task. Default `false`. See [Reminders](#reminders). |
| `EMAIL_FROM_NAME` | Sender name. Default `Task Service`. |
| `CORS_ORIGINS`, `CORS_HEADERS`, `CORS_METHODS` | Comma-separated lists of what browsers may use |
| `LOG_LEVEL` | Default `info` |
| `LOG_DIR` | Optional folder for log files, in development only |
| `LOG_BODY` | `true` also logs request and response bodies. Default `false`. |
| `JOBS_BASIC_USER`, `JOBS_BASIC_PASSWORD` | Credentials for the worker's status API |
| `JOBS_HEADER_NAME`, `JOBS_HEADER_VALUE` | A header that the status API requires as well |
| `JOB_ALERT_EMAIL` | Where the `monitor-jobs` job sends its alerts. The default, `job-alerts@example.com`, is a placeholder. |
| `AUDIT_DATA_TO_KEEP_DAYS` | Older audit and notification logs are deleted by the `cleanup` job |
| `PG*_SANDBOX`, `PG*_PROD` | Database connection for each environment: `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE`, `PGSCHEMA`, and optional pool settings and `PGSSL` |

`NODE_ENV` decides which database is used: `sandbox` (set by `npm run dev`) or `production` (set in `gcp/backend/*.yaml`).

**`frontend/.env`**

| Variable | Description |
|---|---|
| `VITE_TSKSVC_APPID` | ID of this app in the auth service. Built into the app, so set it before building. |

## How it works

### Tasks and instances

A **task** is the plan: what to do, who does it, and how often. An **instance** is one occurrence of it, with a due date and a status:
`pending`, `completed` or `skipped`.

- `recurrence` is the number of days between occurrences, from 0 (once) to 365.
- A task has one upcoming instance at a time. The first is due on the start date and is created together with the task.
- After an instance is completed, `generate-instances` creates the next one, due `recurrence` days after the
  **completion** date, not after the old due date. Nothing is created after the task's end date.
- After an instance is skipped, the next one is due `recurrence` days after its due date. If that day is already over, the
  next one that is not is used, so a late skip leaves no backlog.
- A one-time task is finished once its instance is completed or skipped.
- Each instance gets its own copy of the task's checklist. It can only be completed when every item is done, or when the user
  chooses to complete the items along with it.
- Changing a task's dates or recurrence replaces the instances that are not completed. Completed ones are kept.
  This is refused if one of the replaced instances has notification logs, and so is deleting a task or instance that has them.

### Reminders

`USE_DIGEST_NOTIFICATION` decides which emails the `send-notifications` job sends. Only one of the two is active at a time, and
neither when `NOTIFICATIONS_ENABLED` is `false`.

**`false` (default): a reminder per task.** Each task can have several reminders. A lead time of less than a day counts back from the
exact due time. A lead time in days goes out at the reminder's send time, in the recipient's timezone.

- A reminder that is more than 24 hours late and was never tried is not sent.
- Every reminder is recorded in `notification_logs`.

**`true`: one daily email.** Each member gets one email a day, just after 5 in the morning in their own timezone, with all their open
tasks that are due that day. The reminders set on a task are kept, but not used.

- No email is sent when nothing is due. Overdue tasks are not included.
- Nothing is sent, or retried, after noon.
- Tasks added after 5 in the morning are not included that day.
- `notification_logs` gets one row for each task in the email, of type `manual` and with the subject `Task(s) Due Today`. The job
  uses that subject to see that the email of the day was already sent.

In both cases:

- Failed emails are retried after 5 minutes, 15 minutes, 1 hour and 4 hours, up to 5 attempts in total.
- Reminders can also be sent by hand, at most once per 10 minutes for the same instance and recipient.
- They go to the member's notification email if there is one, otherwise to their normal email.

### Sign-in and permissions

The auth service owns accounts, passwords, roles and permissions. The browser reaches it through the API, which forwards `/auth/api/*`
(`backend/src/middleware/proxy.ts`). Every other request carries a bearer token, which the API validates with the auth service.

Each endpoint requires a permission from `common/src/dto/permissions.ts`, such as `TASKSVC_TASK_READ`. The frontend uses the same names to
hide what a user may not do. Superusers can do everything.

Accounts and members are separate records. They are matched by email address.

## API

All endpoints are under `/api/v1` and need a bearer token, except the health check.

| Path | Methods | For |
|---|---|---|
| `/tests/ping` | GET | Health check, no token needed |
| `/members`, `/members/:id` | GET, POST, PATCH, DELETE | Members |
| `/tasks`, `/tasks/:id` | GET, POST, PATCH, DELETE | Tasks |
| `/tasks/task-areas` | GET | All task areas in use |
| `/tasks/:taskId/items`, `.../:itemId` | GET, POST, PATCH, DELETE | Checklist of a task |
| `/tasks/:taskId/notification-configs`, `.../:configId` | GET, POST, PATCH, DELETE | Reminders of a task |
| `/task-instances`, `/task-instances/:id` | GET, POST, PATCH, DELETE | Instances |
| `/task-instances/:id/complete`, `/skip`, `/reopen` | PATCH | Change the status of an instance |
| `/task-instances/:id/notify` | POST | Send a reminder now |
| `/task-instances/:instanceId/items` | GET | Checklist of an instance |
| `/task-instances/:instanceId/items/:itemId` | PATCH | Notes of a checklist item |
| `/task-instances/:instanceId/items/:itemId/complete`, `/reopen` | PATCH | Tick or untick a checklist item |
| `/notification-logs` | GET | Reminders that were sent or failed |

In development, the full documentation is at <http://localhost:7401/docs> (API) and <http://localhost:7402/docs> (worker). It is
not available in production.

## Scheduled jobs

The worker runs these jobs inside its own process. Times are in UTC, and the schedule is in `backend/src/workers/job.definitions.ts`.

| Job | Schedule | What it does |
|---|---|---|
| `generate-instances` | Every 5 minutes, at :00, :05, ... | Creates the next instance of recurring tasks |
| `send-notifications` | Every 5 minutes, at :02, :07, ... With the daily email: every 15 minutes, at :01, :16, ... | Sends the [reminders](#reminders) or daily emails that are due, and retries failed ones |
| `monitor-jobs` | Every 5 minutes, at :03, :08, ... | Emails `JOB_ALERT_EMAIL` when another job is stuck or keeps failing |
| `cleanup` | Every day at 03:34 | Deletes audit and notification logs older than `AUDIT_DATA_TO_KEEP_DAYS` |

- The worker must stay up for the jobs to run, so `gcp/backend/app-job.yaml` always keeps one instance running.
- Every run is claimed in the `job_runs` table first, so two workers never run the same job at the same time.
- A failed job runs again at its next scheduled time.
- A job that was interrupted stays `running` in `job_runs`. After 10 minutes it counts as stuck, and its next scheduled run
  takes over.
- A job is failing when it had no success in about its last 3 runs, whether they failed or were interrupted. `job_runs` only
  keeps the last run, so this is judged by the time from the last success to the last start. After the worker has been
  down for a while, one failed run can therefore be enough.
- Alerts are always sent, in every environment and whatever `NOTIFICATIONS_ENABLED` is.
- An alert is sent once per problem, and again every 24 hours while it lasts. The monitor runs in the worker too, so it
  cannot report that the worker itself is down.
- `GET /job/v1/status` shows the last run of each job. It needs the `JOBS_*` credentials and header.
- `GET /job/v1/tests/ping` is the health check.

## Database

Migrations are SQL files in `backend/migrations`, run by node-pg-migrate.

```bash
npm run migrate:create -- my-change       # new file in backend/migrations
npm run migrate:up                        # sandbox
npm run migrate:down                      # sandbox, undoes the last one
DB_ENV=prod npm run migrate:up            # production
```

Undoing a migration in production is refused unless `ALLOW_PROD_DOWN=true` is set.

After changing the tables, also update `backend/src/database/schema`, which Drizzle uses.

Some rules live in the database as triggers: valid timezones, instances within the dates of their task, no completed instance with open
checklist items, and the audit log of who changed what.

## Testing

| Command | What it runs |
|---|---|
| `npm run test:frontend` | Frontend tests in jsdom, with a fake API (Vitest, Testing Library, MSW) |
| `npm run test:watch` | The same, rerun on every change |
| `npm run test:coverage` | The same, with a coverage report. Fails below 90%. |
| `npm run test:backend` | Backend tests over HTTP, against an in-memory PostgreSQL (Vitest, Supertest, PGlite) |
| `npm run test` | Frontend and backend tests |
| `npm run test:e2e` | Browser tests of the whole app (Playwright) |

None of them need a database, a `.env` file or a running app.

The browser tests build the frontend and run it with the real API, on ports 7411 and 7412, so `npm run dev` can stay on. Only the
database, auth service and email service are replaced (`backend/test/e2e`). Install the browser once:

```bash
npx -w frontend playwright install chromium
```

To run a single file, or tests with a certain name:

```bash
npm run test:frontend -- Home.test.tsx
npm run test:backend -- tasks
npm run test:e2e -w frontend -- -g "phone"
```

If tests fail to start, check the Node version first: `node -v` must show 24. With nvm, run `nvm use 24`.

## GitHub workflows

| Workflow | Runs on | What it does |
|---|---|---|
| `webpack.yml` | Pull requests to `main`, and pushes to it | Formatting, lint, types and build; backend tests; frontend tests with coverage; browser tests |
| `migrate.yml` | Pull requests to `main` | Migrates the **sandbox** database |
| `migrate.yml` | Pushes to `main` | Migrates the **production** database |

Merging to `main` therefore changes the production database, but does not deploy the app. `migrate.yml` reads the database settings
from the repository's secrets.

## Deployment

The app runs on Google App Engine as three services in one project. `gcp/dispatch.yaml` sends each URL to the right one.

| Service | Configuration | Serves |
|---|---|---|
| `default` | `gcp/frontend/app.yaml` | The built frontend |
| `api` | `gcp/backend/app-api.yaml` | `/api`, `/auth/api` |
| `job` | `gcp/backend/app-job.yaml` | `/job` |

**1. Prepare.** This builds everything and copies it into `gcp/`. It also copies `backend/.env`, so the `PG*_PROD` values and other settings
in it are what production will use.

```bash
npm run gcp:prepare
```

**2. Deploy.** Run the migrations first if they have not been run by the workflow.

```bash
gcloud init [optional]
gcloud app deploy gcp/backend/app-api.yaml --project=tasksvc
gcloud app deploy gcp/backend/app-job.yaml --project=tasksvc
gcloud app deploy gcp/frontend/app.yaml --project=tasksvc
gcloud app deploy gcp/dispatch.yaml --project=tasksvc
```

**3. Check** that `/api/v1/tests/ping` and `/job/v1/tests/ping` answer with `"isDbReady": true`.

`npm run gcp:clean` removes the prepared files, including the copy of `.env`.

## Scripts

Run these from the root folder. Those for [testing](#testing) and the [database](#database) are listed above.

| Script | Description |
|---|---|
| `npm run dev` | Starts the frontend, API and worker |
| `npm run dev:lite` | The same without the worker |
| `npm run dev:frontend`, `dev:backend`, `dev:backend:worker`, `dev:common` | Starts just one of them |
| `npm run build` | Builds common, backend and frontend |
| `npm run clean` | Removes the build output |
| `npm run type-check` | Checks the types |
| `npm run lint`, `lint:fix` | Checks the code with ESLint, or fixes what it can |
| `npm run prettier`, `prettier:write` | Checks the formatting, or fixes it |
| `npm run update-deps` | Updates all dependencies to their latest versions |
| `npm run gcp:prepare`, `gcp:clean` | Prepares a deployment, or removes its files |

## License

[MIT](LICENSE)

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
gcloud app create --project=taskjobssvc --region=us-west2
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
gcloud app deploy gcp/backend/app-job-default.yaml --project=taskjobssvc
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
