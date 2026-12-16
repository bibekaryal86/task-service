# task-service



**Deploy to GCP App Engine**

1. `npm run clean`
2. `npm run build`
3. `npm run gcp:prepare`
4. `gcloud init`
5. `gcloud app deploy gcp/backend/app-backend.yaml`
6. `gcloud app deploy gcp/backend/app-worker.yaml`
7. `gcloud app deploy gcp/frontend/app.yaml`
8. `gcloud app deploy gcp/dispatch.yaml`
