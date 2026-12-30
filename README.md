# boardwalker

Boardwalker is a tool for collecting, arranging, and sharing visual material without feeds, algorithms, or social pressure.

## Personal library on a Mac Mini

For a new long-lived library, use [managed Mac Mini releases](INTERNAL.md). This path tests each commit, snapshots the library, and migrates a separate copy before switching. It also supports login startup, daily restore checks and encrypted offsite backups.

### Manual Personal launcher

Install Node.js 22 or 24 and start Docker Desktop with Compose v2 or newer. From a separate checkout for your personal library, run:

```sh
npm ci
npm run personal -- --build
```

Open http://127.0.0.1:3000 on the Mac. Subsequent launches use `npm run personal`. Repeat the two commands after updating the code. Stop the app with Ctrl+C. To stop its database, run `docker stop boardwalker-personal-postgres-1`.

This command runs a single library without login. Anyone using the Mac can open it. Keep the app on loopback and avoid forwarding its port. Boards, search, uploads, and Trash work locally. Delete Forever clears items from Trash manually.

The launcher starts a dedicated PostgreSQL 16 container on loopback port 55438, runs migrations and stores the images and generated credentials under `~/.boardwalker`. Back up that directory **and** the PostgreSQL database. With the app stopped and the database running, use `docker exec boardwalker-personal-postgres-1 pg_dump -U postgres -Fc boardwalker > library.dump` outside the checkout. Keep the Docker volume when upgrading.

## Public web deployment

Use the default web mode with a separate database, Supabase authentication and private Storage bucket, and the variables in `.env.example`. Configure the public site URL for generated links. Run `npm ci`, `npm run db:generate`, `npx prisma migrate deploy`, `npm run build` and `npm start`. The personal launcher sets `BOARDWALKER_MODE=personal` only for its own processes. Web accounts and their data stay separate from the personal library.

## Agent and phone capture

[Connect an MCP client, use the command line, or build an iPhone Shortcut](CAPTURE.md) to save posts by link and images directly to an existing board. Run `npm run --silent capture -- boards` to list destinations and `npm run --silent mcp` to serve tools over stdio.

## Pieces

1. Tile
- An individual image or visual artifact.
- A stable URL for that item.
- Title or short caption. Optional, not expressive.
- Source attribution. Very important if you want this to feel like a tool.
- Image upload via drag or file picker.
- Save from URL.
- Link back to source.
- Lightweight metadata.
- Basic bookmarks.

2. Board
- Boards are just ordered or arranged sets of tiles.
- Boards have a name and optional description.
- Boards can be public, private, or link-shared.
- Simple creation.
- Grid or masonry-style layout.
- Clear ownership.
- Basic bookmarks.

3. Sharing
- Share an entire board via link.
- Public boards can be viewed without login.
- Tile pages have stable URLs, with visibility derived from ownership and board access.
- Read-only by default.
- Stable URLs.
- Embedding or preview.

4. Discovery
- Search by keyword.
- Browse within a board.
- Browse public boards by owner.
- Bookmark users, boards, or tiles for private navigation only.

5. Organization mechanics
- Move newest tiles to the top by default.
- Move tiles between boards.
- Duplicate tiles.
- Rename boards.

6. Optional but powerful additions
- Notes on tile. Short, factual.
- Export. Zip, PDF, or JSON.
- Private boards for work in progress.

## What Not To Do
- No home feed of any kind.
- No algorithmic ranking, recommendations, or "for you" surfaces.
- No trending content or popularity-driven discovery.
- No infinite scrolling or passive consumption loops.
- No follower graphs or social networks.
- No notifications about other users' activity.
- No public popularity metrics such as likes, reactions, or view counts.
- No framing around inspiration, mood, vibes, or self-expression.
- No emotional or aspirational language in the UI.
- No storytelling, commentary threads, or discussion-first interactions.
- No automatic organization, AI tagging, or system-imposed structure.
- No rearranging or reinterpreting user content without explicit user action.
- No implicit collaboration.
- No silent edits on shared boards.
- No gamification, streaks, or engagement rewards.
- No forced login for viewing shared boards when avoidable.
- No friction that blocks simple link sharing.
