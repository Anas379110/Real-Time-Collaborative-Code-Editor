# Real-Time Collaborative Code Editor

A browser editor where several people edit the same text at once. Edits are merged with Operational Transformation (OT), so everyone ends with the same document without locking.

**Live:** https://real-time-collaborative-code-editor-5frf.onrender.com/ (free Render instance: sleeps after 15 minutes idle and takes about a minute to wake; the disk resets, so SQLite data and in-memory rooms do not persist).

## What it does
- Rooms: open `/?room=name`, share the link, and everyone in that room edits one document.
- OT for plain text: insert and delete operations, transformed against concurrent edits on the server and in each client. Late joiners get the merged document.
- Live count of people in the room, line numbers, automatic reconnect.

## Verified by tests
- 5,000 random pairs of concurrent edits give the same text whichever order they are applied (the OT convergence property).
- 200 randomized rounds of three clients with delayed, reordered delivery all converge with the server.
- A WebSocket test with two real clients and a late joiner, plus health and static-file checks.

## Limits
- Plain text only: no syntax highlighting yet, no cursors of other users, no authentication.
- Rooms live in server memory, so a restart (and the free host sleeping) clears them.
- One server process; there is no Redis Pub/Sub or database in this version.

## Run
```
docker compose up --build        # http://localhost:8080
npm ci && npm test && npm start
```

## Stack
Node.js, ws (WebSockets), plain JavaScript front end, Docker, GitHub Actions (tests and a container smoke test).

## Future development
- Syntax highlighting, remote cursors and presence names.
- Redis Pub/Sub so several servers can share rooms, and PostgreSQL for saved documents.
