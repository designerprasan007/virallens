# ViralLense

ViralLense is a web app for creating an account, uploading PDF documents, and asking questions about those documents. It has a Next.js frontend and a NestJS API. PDF processing runs in the background, and chat answers use matching passages from the signed-in user's documents.

This guide explains how to run the project on a developer's local machine. The API and Redis run in Docker; the frontend runs with Node.js. MongoDB Atlas, OpenAI, and Voyage AI are hosted services and require credentials.

## Requirements

Before starting, make sure you have:

- Git and access to this project.
- Docker Desktop installed and running.
- Node.js 20.19 or newer and npm for the frontend. The included `.nvmrc` files select Node.js 20.20.2 when using nvm.
- A MongoDB Atlas database and permission to create a Vector Search index.
- An OpenAI API key and a Voyage AI API key.

You do not need to install MongoDB or Redis locally.

## 1. Get the project

Open a terminal in the project directory (the directory containing this README). If you have not downloaded the project yet, clone it using the repository URL provided by the project owner:

```sh
git clone <repository-url>
cd <repository-folder>
```

## 2. Prepare MongoDB Atlas

1. Create or select a MongoDB Atlas cluster and database.
2. Create a database user and allow the developer's current IP address in **Network Access**.
3. Copy the cluster connection string. Replace its username, password, cluster, and database placeholders as needed. The connection string must be URL-encoded if the password contains reserved characters.
4. In Atlas, create a Vector Search index on the `pdf_chunks` collection using the following definition. Name the index `pdf_chunks_vector` (or use the same name configured by `ATLAS_VECTOR_INDEX` in the next step).

```json
{
  "fields": [
    {
      "type": "vector",
      "path": "embedding",
      "numDimensions": 1024,
      "similarity": "cosine"
    },
    {
      "type": "filter",
      "path": "userId"
    }
  ]
}
```

The index is required for document-grounded chat. If you change the Voyage embedding dimensions, set the same number of dimensions in the Atlas index. See [server/README.md](./server/README.md) for additional index and API details.

## 3. Configure the backend

Copy the example environment file:

```sh
cp server/.env.example server/.env
```

On Windows PowerShell, use:

```powershell
Copy-Item server/.env.example server/.env
```

Open `server/.env` and set these values:

| Variable | What to provide |
| --- | --- |
| `MONGODB_URI` | MongoDB Atlas connection string from step 2 |
| `OPENAI_API_KEY` | OpenAI API key (used to generate chat responses) |
| `VOYAGE_API_KEY` | Voyage AI API key (used to create embeddings) |
| `JWT_SECRET` | A private, random secret with at least 32 characters |

The other settings in the example file have local-development defaults. Docker Compose supplies the Redis connection automatically. Keep `server/.env` private and do not commit it or share it in screenshots or support messages.

## 4. Start the API and background worker

Make sure Docker Desktop is running, then run this command from the project root:

```sh
docker compose up --build
```

The first run builds the API image and may take a few minutes. Compose starts Redis and then the API, which also runs the PDF processing worker. Wait until the API reports healthy, then open [http://localhost:8000/api/health](http://localhost:8000/api/health). The health endpoint should respond successfully.

Leave this terminal running while you use the app. To check container status in another terminal, run `docker compose ps` from the project root.

## 5. Configure and start the frontend

In a second terminal, switch to Node.js 20.20.2. With nvm installed:

```sh
cd client
nvm install
nvm use
```

If nvm is not available, install and use Node.js 20.20.2 with your preferred Node.js version manager. Then create the frontend environment file:

```sh
cp .env.example .env.local
```

On Windows PowerShell, use `Copy-Item .env.example .env.local`.

The example sets `BACKEND_API_URL=http://localhost:8000/api`, which points the frontend to the Dockerized API. Install dependencies and start Next.js:

```sh
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## 6. Try the app

1. Create an account or sign in.
2. Upload a PDF (up to 20 MB by default).
3. Wait for the file status to become **Ready**. Processing may take a little while.
4. Ask a question about the uploaded document in the chat.

Each user's files and chat are scoped to their account. The application stores file data and user data in MongoDB Atlas; Redis is used for background processing.

## How it works

The app is split into a Next.js frontend and a NestJS API. The frontend calls same-origin Next.js API routes, which proxy requests to the backend. The backend validates requests, authenticates users, and accesses MongoDB Atlas. Docker Compose runs the API and Redis; Atlas and the AI providers remain external services.

### Sign-in and data boundaries

- Signup and login validate credentials, hash passwords with bcrypt, and issue a signed JWT in an HTTP-only cookie.
- The frontend proxy keeps the token in an HTTP-only cookie and forwards it to protected API routes. Browser JavaScript does not need to read the token.
- File metadata, user accounts, messages, extracted PDF chunks, and embeddings are stored in MongoDB. PDF bytes are stored in MongoDB GridFS.
- File and chat queries are scoped to the authenticated user's ID.

### PDF upload and chat flow

1. The API checks that an upload is a PDF, enforces a 20 MB maximum by default, and stores the PDF in GridFS.
2. The API adds a job to BullMQ. Redis holds the queue so parsing and embedding do not have to finish during the upload request. The worker retries failed jobs up to three times.
3. The worker extracts text from the PDF, splits it into overlapping text chunks, and creates embeddings through Voyage AI. The default chunk size is 1,800 characters with 200 characters of overlap; embeddings use Voyage's `voyage-4` model with 1,024 dimensions.
4. When a user asks a question, the API embeds that question, searches Atlas Vector Search for up to six matching chunks belonging to that user, and sends the excerpts and question to OpenAI for an answer with source filenames.
5. The user question and generated answer are saved in MongoDB and returned to the frontend.

Chat history is saved and displayed, but previous turns are not currently passed into the model when generating a new answer. Each answer is based on the latest question and its retrieved PDF excerpts.

## Decisions and trade-offs

- **MongoDB Atlas instead of a locally managed database:** Atlas provides the database and vector search used by this prototype, reducing local setup. The trade-off is that running the app still requires a reachable Atlas account, credentials, network access, and a correctly configured vector index.
- **Redis and BullMQ for PDF jobs:** Processing happens asynchronously and can retry transient failures, so a slow PDF or AI provider does not hold the upload request open. This adds a Redis dependency and means the API and Redis must both be available for indexing.
- **Voyage AI for embeddings and OpenAI for answer generation:** These are separate provider integrations so the embedding and chat-generation models can be selected independently. This means the document text and question excerpts are sent to external AI services and both services incur usage costs.
- **Simple overlapping character chunks:** This keeps ingestion straightforward and preserves some context across chunk boundaries. It does not understand document layout, page structure, tables, or semantic section boundaries, so retrieval quality can vary.
- **Next.js server-side API proxy and HTTP-only cookies:** This keeps the session token out of browser JavaScript and gives the browser a same-origin API surface. It adds a proxy hop and means frontend and API origin/configuration must agree.
- **Docker Compose for the backend and Redis, not Atlas or AI providers:** This makes local API/queue setup repeatable without asking each developer to install MongoDB or Redis. External services still need credentials and internet access.
- **A small, focused feature set:** The implementation prioritizes signup/login, PDF upload, background indexing, and document-grounded chat over broader account and collaboration features.

## Not built (intentionally out of scope)

- **OCR for scanned/image-only PDFs:** The current parser extracts embedded text. OCR needs a separate service or processing pipeline and introduces additional accuracy, latency, and cost considerations. Scanned PDFs may produce no usable text.
- **Team workspaces, sharing, and roles:** The current ownership model is per user. Collaboration requires explicit sharing rules and authorization boundaries, so it was left out rather than exposing documents accidentally.
- **Password recovery, email verification, and MFA:** These require email delivery, recovery/identity workflows, and additional operational controls. The current authentication is a minimal prototype flow, not a complete account-security product.
- **Billing, quotas, and organization-level usage controls:** AI, database, and storage costs are usage-dependent. These controls need product and pricing requirements that are not defined here.
- **Web search, citations to external sites, or general-purpose chat:** Answers are intentionally limited to the user's indexed PDFs and cite uploaded filenames. Other sources would change the product's trust and provenance model.
- **Production deployment and operations:** There is no production infrastructure definition, managed-secret setup, centralized monitoring/alerting, backup/restore runbook, or automated scaling configuration in this repository. Local Docker Compose is a development setup, not a production deployment plan.

## Biggest product risks

1. **Privacy and handling of sensitive documents:** Uploaded PDFs are stored in the configured MongoDB Atlas database, and extracted passages are sent to Voyage AI for embeddings and OpenAI for answer generation. Confirm provider terms, data retention, access controls, region, and customer consent before using real or regulated data. Never use development credentials for client production data.
2. **Answer quality and trust:** Vector search can retrieve incomplete or irrelevant passages, and generated answers can still be wrong despite instructions to stay grounded. Users should verify important answers against the cited source documents. There is no formal evaluation suite or confidence/quality gate described in this prototype.
3. **Authentication and abuse protections need production review:** Password hashing and HTTP-only cookies are implemented, but the project does not provide a complete production account-security posture such as MFA, recovery/verification flows, rate limiting, or a documented security assessment. Review cookie, CSRF, CORS, secret rotation, and deployment settings before exposing the service publicly.
4. **Availability and recovery:** The API depends on Atlas, Redis, Voyage AI, and OpenAI. Provider outages, quota limits, network restrictions, or a misconfigured Atlas index can block uploads, indexing, or chat. Production use needs tested backups, recovery procedures, monitoring, and clear handling of stuck/failed jobs.
5. **PDF compatibility and resource use:** Text extraction may fail on scanned, malformed, encrypted, or layout-heavy PDFs. Uploads are buffered in memory and currently limited to 20 MB; larger concurrent uploads can increase memory pressure. OCR, file-scanning, and load testing have not been implemented.
6. **Operating cost and abuse:** Each indexed chunk and chat request can incur storage or third-party API costs. The prototype does not include user quotas, budget alerts, or application-level request limits, so public exposure without those controls could lead to unexpected spend.

## Stop and restart

- Stop the frontend with **Ctrl+C** in its terminal.
- Stop the API and Redis with **Ctrl+C** in the terminal running `docker compose up`.
- To start the backend again later, run `docker compose up` from the project root. To rebuild after backend code or Docker configuration changes, run `docker compose up --build`.

`docker compose down` also stops and removes the containers. Redis uses a persistent Docker volume, so stopping the containers does not remove its data. MongoDB Atlas data is not deleted when stopping Docker.

## Troubleshooting

- **Docker cannot connect or the daemon is unavailable:** Start Docker Desktop and wait for it to finish starting, then retry `docker compose up --build`.
- **API does not become healthy:** Check that all required backend values are set in `server/.env`. Inspect API output with `docker compose logs -f api`.
- **MongoDB connection fails:** Verify the Atlas URI, database user/password, and that your current IP is allowed in Atlas Network Access.
- **PDF stays queued or processing fails:** Keep the API and Redis containers running. Check worker/API output with `docker compose logs -f api`.
- **Chat cannot find document passages:** Confirm the Atlas Vector Search index exists on `pdf_chunks`, is named `pdf_chunks_vector` (or matches `ATLAS_VECTOR_INDEX`), and uses the configured embedding dimensions.
- **Frontend cannot connect to the API:** Confirm the API health page responds and `client/.env.local` contains `BACKEND_API_URL=http://localhost:8000/api`. Restart `npm run dev` after changing the environment file.
- **A port is already in use:** Stop the other process using port 3000 (frontend) or 8000 (API), then restart the affected service.

For detailed backend configuration and the API contract, see [server/README.md](./server/README.md). For frontend-specific notes, see [client/README.md](./client/README.md).
