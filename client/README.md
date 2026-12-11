# ViralLense

A ViralLense Next.js and TypeScript frontend with signup, login, PDF upload, and document-grounded chat.
The interface is styled with Tailwind CSS.

## Run locally

1. Use Node.js 20.19 or newer, run `npm install` in `client/` and `server/`.
2. Configure `server/.env` using `server/.env.example` and start the API with `npm run start:dev` in `server/`.
3. Copy `client/.env.example` to `client/.env.local` and start the UI with `npm run dev` in `client/`.

The Next.js server proxies API calls to NestJS. JWTs are stored in an HTTP-only cookie and never exposed to browser JavaScript.

See `../server/README.md` for backend setup, endpoint details, and the required Atlas Vector Search index.
