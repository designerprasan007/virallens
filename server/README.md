# ViralLense API

NestJS on the Express adapter. MongoDB stores users, messages, file metadata, and PDF chunks; PDF bytes are stored in GridFS. BullMQ uses Redis for durable PDF parsing and embedding jobs. Voyage AI creates document and query embeddings. The chat retrieves only the signed-in user's PDF chunks with MongoDB Atlas Vector Search, then uses OpenAI to produce a grounded answer.

## Setup

### Docker (recommended)

Docker Desktop is the only local runtime you need; MongoDB Atlas, OpenAI, and Voyage AI remain hosted services.

1. Copy `server/.env.example` to `server/.env` and configure `MONGODB_URI`, `OPENAI_API_KEY`, `VOYAGE_API_KEY`, and a random `JWT_SECRET` of at least 32 characters. Compose supplies the internal Redis URL automatically; no host Redis installation is needed.
2. From the repository root, run `docker compose up --build`.
3. Check `http://localhost:8000/api/health`. Stop the stack with `docker compose down`; Redis data remains in its named volume.

The API listens on port 8000 under `/api`. The frontend can keep using `BACKEND_API_URL=http://localhost:8000/api`.

### Run the API directly (optional)

Use Node.js 20.19 or newer (the included `.nvmrc` selects 20.20.2), install dependencies in `server/`, and set `REDIS_URL` to a reachable Redis service before running `npm run start:dev`.

The client uses `BACKEND_API_URL=http://localhost:8000/api`. For production, set `COOKIE_SECURE=true` and set `CLIENT_ORIGIN` to the frontend origin. Uploads are PDFs up to 20 MB by default. `MAX_UPLOAD_BYTES` can lower that limit.

## Atlas Vector Search index

Create a vector search index on the `pdf_chunks` collection named by `ATLAS_VECTOR_INDEX` (default: `pdf_chunks_vector`):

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

The ingestion worker and chat query embedder both use Voyage AI's `voyage-4` model with 1024 dimensions by default. They send `inputType: "document"` and `inputType: "query"` respectively. Set `VOYAGE_EMBEDDING_DIMENSIONS` to a supported Voyage output dimension (`256`, `512`, `1024`, or `2048`) and use that same dimension in the Atlas index. OpenAI remains configured only for chat completion.

After switching providers, existing OpenAI vectors are incompatible with Voyage vectors. Re-index existing PDFs (or remove their existing `pdf_chunks` and re-upload them) before asking questions about those files. Also recreate/update the Atlas index if you choose a dimension other than 1024.

## API

The backend returns errors as `{ "statusCode": ..., "message": "...", "error": "..." }`.

| Method | Path | Auth | Request / response |
| --- | --- | --- | --- |
| POST | `/api/auth/signup` | No | `{ name, email, password }` -> `{ user, accessToken }` |
| POST | `/api/auth/login` | No | `{ email, password }` -> `{ user, accessToken }` |
| POST | `/api/auth/logout` | No | Clears the HTTP-only session cookie |
| GET | `/api/auth/me` | Yes | `{ user }` |
| POST | `/api/files/upload` | Yes | Multipart `file` (PDF) -> `{ file }`, initially `queued` |
| GET | `/api/files` | Yes | `{ files }`, each with `queued`, `processing`, `ready`, or `failed` status |
| DELETE | `/api/files/:id` | Yes | Deletes the user's file and indexed chunks |
| GET | `/api/chat/messages` | Yes | `{ messages }` |
| POST | `/api/chat/messages` | Yes | `{ content }` -> `{ messages: [userMessage, assistantReply] }` |

Auth routes set an HTTP-only `session_token` cookie and return the access token so the same-origin Next.js proxy can store it as its own HTTP-only cookie. Protected calls may authenticate with that cookie or a bearer token. Passwords are hashed with bcrypt; all file and chat reads are scoped to the authenticated user.

PDF parsing, chunking, and embedding run as retryable BullMQ jobs processed by the Nest app's PDF worker. Keep the API and Redis services running. The worker logs when it becomes ready and when jobs start, complete, or fail; queued file status is reconciled from BullMQ when the file list is requested. Chat responses use the closest matching chunks from the user's indexed PDFs and cite source filenames. Configure a live Atlas deployment with the vector index to exercise these workflows end-to-end.
