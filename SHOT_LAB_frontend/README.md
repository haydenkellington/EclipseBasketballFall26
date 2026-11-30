# SHOT LAB Frontend

React, TypeScript, and Vite frontend for the SHOT LAB NBA shot prediction application.

The frontend connects to the FastAPI backend in the parent repository. It uses the existing historical shot probability model and does not require a Gemini API key.

## Requirements

- Node.js and npm
- The SHOT LAB Python backend running locally

## Install dependencies

From this directory, run `npm install`.

## Start the frontend

Run `npm run dev` and open http://localhost:3000.

## Start the backend

From the root of the EclipseBasketballFall26 repository, run:

`.\.venv\Scripts\python.exe -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000`

The frontend currently uses `http://127.0.0.1:8000` as its API base URL, configured in `src/services/shotLabApi.ts`.

## API documentation

- Health: http://127.0.0.1:8000/api/health
- Model catalog: http://127.0.0.1:8000/api/catalog
- Interactive API documentation: http://127.0.0.1:8000/docs

## Validation

- TypeScript checks: `npm run lint`
- Production build: `npm run build`
