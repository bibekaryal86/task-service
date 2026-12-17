# task-service



**Deploy to GCP App Engine**

0. Start from Step 4, 1-3 are included in 4 now
1. `npm run gcp:clean`
2. `npm run clean`
3. `npm run build`
4. `npm run gcp:prepare`
5. `gcloud init`
6. `gcloud app deploy gcp/backend/app-api.yaml`
7. `gcloud app deploy gcp/backend/app-job.yaml`
8. `gcloud app deploy gcp/frontend/app.yaml`
9. `gcloud app deploy gcp/dispatch.yaml`
