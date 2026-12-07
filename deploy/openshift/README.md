# OKD / OpenShift deployment

PlayCoach deploys as two Git-backed S2I builds on UBI10 images plus a runtime
template, following the TuxTimeSync pattern (Templates, ImageStreams,
BuildConfigs, immutable image digests).

## Architecture

| Component | Build | Runtime |
| --------- | ----- | ------- |
| `playcoach-api` | S2I from `ubi10/python-312-minimal`, `backend/` context dir (uvicorn via `app.sh`, deps from `requirements.txt`) | FastAPI on :8080, PostgreSQL data, VAPID keys on the `playcoach-data` PVC |
| `playcoach-web` | S2I from `ubi10/nodejs-22-minimal`, `frontend/` context dir (`postinstall` runs the Vite build) | `vite preview` serving `dist/` on :8080 |
| `playcoach-postgresql` | — (sclorg `postgresql-16-c9s` image) | PostgreSQL 16 on the `playcoach-postgresql` PVC |

Both are exposed on **one host** with path-based Routes: `/` → web and
`/api` → API, so the frontend is built with same-origin `VITE_API_URL=""`
and no CORS is involved. TLS terminates at the edge with HTTP→HTTPS redirect
(required for the installable team app and web push).

## Build and first deployment

```sh
oc new-project playcoach
oc process --local -f deploy/openshift/builds.yaml | oc apply -f -
oc start-build playcoach-api --follow
oc start-build playcoach-web --follow
```

Pass `-p SOURCE_URL=... -p SOURCE_REF=...` to build another repository or a
release ref. For a private repository, create a read-only source Secret and
reference it from `spec.source.sourceSecret.name` on both BuildConfigs.

Capture the internal registry **manifest digests** from the ImageStreams:

```sh
oc get istag playcoach-api:latest -o jsonpath='{.image.dockerImageReference}'
oc get istag playcoach-web:latest -o jsonpath='{.image.dockerImageReference}'
```

Bootstrap the generated secrets once (**`oc create`, not `apply`** — replacing
the JWT secret signs out every coach; replacing the DB password does not
reconfigure an existing database), then deploy PostgreSQL:

```sh
oc process --local -f deploy/openshift/secrets.yaml | oc create -f -
oc process --local -f deploy/openshift/db-secrets.yaml | oc create -f -
oc process --local -f deploy/openshift/data.yaml \
  -p STORAGE_CLASS=YOUR_STORAGE_CLASS | oc apply -f -
oc rollout status deployment/playcoach-postgresql
```

Apply the runtime with the immutable image references:

```sh
oc process --local -f deploy/openshift/app.yaml \
  -p API_IMAGE=API_IMAGE_WITH_DIGEST \
  -p WEB_IMAGE=WEB_IMAGE_WITH_DIGEST \
  -p STORAGE_CLASS=YOUR_STORAGE_CLASS \
  -p ROUTE_HOST=playcoach.apps.YOUR_CLUSTER_DOMAIN | oc apply -f -
oc rollout status deployment/playcoach-api
oc rollout status deployment/playcoach-web
```

`FRONTEND_URL` is derived from `ROUTE_HOST` and is used in share links, the
team-app manifest and push notification payloads.

## Releases

Rebuild from the release ref, then roll the deployments to the new digests:

```sh
oc start-build playcoach-api --follow
oc start-build playcoach-web --follow
oc set image deployment/playcoach-api api=NEW_API_IMAGE_WITH_DIGEST
oc set image deployment/playcoach-web web=NEW_WEB_IMAGE_WITH_DIGEST
```

## Notes and boundaries

- The API is stateless apart from VAPID keys on the `playcoach-data` PVC;
  application data lives in PostgreSQL (`DATABASE_URL` from the `playcoach-db`
  Secret). SQLite remains the zero-config default for local development.
- Push notifications require the Route's TLS certificate to be trusted by the
  players' browsers.
- Runs under the `restricted-v2` SCC: S2I images support arbitrary UIDs, no
  extra capabilities are requested.
