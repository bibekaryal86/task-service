# task-service



**Deploy to GCP App Engine**

1. `npm run gcp:clean`
2. `npm run clean`
3. `npm run build`
4. `npm run gcp:prepare`
5. `gcloud init`
6. `gcloud app deploy gcp/backend/app-api.yaml`
7. `gcloud app deploy gcp/backend/app-job.yaml`
8. `gcloud app deploy gcp/frontend/app.yaml`
9. `gcloud app deploy gcp/dispatch.yaml`
