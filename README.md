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
