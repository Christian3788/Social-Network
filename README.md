# Commons — Full-Stack Social Network

**Commons** is a Facebook-like social network built with React, TypeScript, Tailwind CSS, Express, SQLite (with versioned SQL migrations), real-time WebSockets, and Docker.

---

## Features

### Authentication & Sessions
- Registration form supporting required fields (**Email**, **Password**, **First Name**, **Last Name**, **Date of Birth**) and optional fields (**Avatar** in JPEG/PNG/GIF, **Nickname**, **About Me**).
- Passwords hashed server-side with `bcryptjs`.
- Persistent login sessions stored in SQLite and authenticated via `HttpOnly; Secure; SameSite=None; Partitioned` cookies until the user clicks **Log out** (always available in the top navigation bar).

### Profiles & Followers
- **Public & Private Profiles**: Users can toggle their own profile between Public and Private at any time, and edit their avatar, nickname, and bio.
- **Profile Contents**: Displays user details (excluding password), user activity, every visible post by the user, and clickable **Followers** and **Following** lists. Private profiles restrict details to accepted followers.
- **Follow Workflow**: Following a public profile succeeds immediately; following a private profile sends a pending follow request that the recipient can **Accept** or **Decline**. Users can unfollow or cancel pending requests at any time.

### Posts & Comments
- Create feed posts and comments with text and optional **JPEG**, **PNG**, or **GIF** attachments stored on disk and referenced in SQLite.
- Three post privacy tiers enforced server-side:
  - **Public** — visible to all authenticated users.
  - **Almost Private (`almost_private`)** — visible only to accepted followers.
  - **Private (`private`)** — visible only to specific followers selected by the post author.
- Like toggle and expandable comment threads on every post.

### Groups & Events
- Browse all groups, search/filter (`All Groups` / `My Groups`), and create new groups with a title and description.
- **Membership Flows**:
  - Any accepted group member can **invite** other users (who can Accept or Decline).
  - Non-members can **request to join**, and only the group **creator** can Accept or Decline join requests.
- **Member-Only Workspace**:
  - Group posts and comments (with JPEG/PNG/GIF upload support) visible strictly to accepted members.
  - **Group Events** with title, description, day/time, and **Going** / **Not going** RSVP voting.
  - Dedicated real-time **Group Chat Room**.

### Real-Time WebSocket Chat & Emojis
- Powered by a native WebSocket server (`/ws`) attached to the HTTP server and authenticated via the session cookie.
- **Direct Messages**: Available whenever at least one user follows the other. Messages are delivered instantly over WebSocket when the recipient follows the sender or has a public profile.
- **Group Chat Rooms**: Real-time messaging across all accepted members of a group.
- Built-in **Emoji Picker** in both direct and group chats, plus live online presence indicators.

### Global Notifications
- Accessible on every page from the top navigation bar and visually separated from private message alerts.
- Pushed in real time over WebSocket and persisted in SQLite for:
  - Incoming **follow requests** (on private profiles) with inline **Accept / Decline** buttons.
  - **Group invitations** with inline **Accept / Decline** buttons.
  - **Group join requests** (to the group creator) with inline **Accept / Decline** buttons.
  - **New group events** created in groups you belong to.
  - Follow request approvals, new followers, and new comments on your posts.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Vite, Lucide Icons
- **Backend**: Node.js 22, Express, `ws` (WebSockets), `better-sqlite3` (SQLite), `bcryptjs`, `multer`, `cookie-parser`
- **Containerization**: Docker multi-stage builds (`backend/Dockerfile`, `frontend/Dockerfile` with Nginx reverse proxy) + `docker-compose.yml`

---

## Project Structure

```text
.
├── backend/
│   ├── Dockerfile
│   └── pkg/
│       ├── auth.ts                       # Sessions, cookies, CSRF & auth middleware
│       ├── routes.ts                     # REST API endpoints
│       ├── uploads.ts                    # JPEG/PNG/GIF magic-byte validation & serving
│       ├── ws.ts                         # WebSocket hub (private/group chat, presence, alerts)
│       └── db/
│           ├── migrations/
│           │   └── sqlite/
│           │       ├── 000001_create_users_table.{up,down}.sql
│           │       ├── 000002_create_sessions_table.{up,down}.sql
│           │       ├── 000003_create_followers_table.{up,down}.sql
│           │       ├── 000004_create_posts_table.{up,down}.sql
│           │       ├── 000005_create_comments_table.{up,down}.sql
│           │       ├── 000006_create_groups_table.{up,down}.sql
│           │       ├── 000007_create_group_events_table.{up,down}.sql
│           │       ├── 000008_create_messages_table.{up,down}.sql
│           │       └── 000009_create_notifications_table.{up,down}.sql
│           └── sqlite/
│               └── sqlite.ts             # SQLite connection, migration runner & initial seed
├── frontend/
│   ├── Dockerfile                        # Multi-stage Vite build + Nginx server
│   └── nginx.conf                        # Reverse proxy for /api, /uploads, and /ws
├── src/
│   ├── App.tsx                           # App shell, routing & live WebSocket state
│   ├── types.ts                          # Shared TypeScript interfaces
│   ├── lib/api.ts                        # Fetch wrapper & date/media helpers
│   └── components/
│       ├── AuthView.tsx                  # Registration & login views
│       ├── Avatar.tsx                    # Avatar component with fallback initials
│       ├── ChatView.tsx                  # Direct & group real-time messaging hub
│       ├── EmojiPicker.tsx               # Chat emoji picker popover
│       ├── FeedView.tsx                  # Post composer, privacy controls & feed stream
│       ├── GroupsView.tsx                # Groups directory, posts, events, chat & members
│       ├── Navbar.tsx                    # Top navigation bar, global notifications & logout
│       ├── PeopleView.tsx                # Searchable directory & follow controls
│       └── ProfileView.tsx               # Public/private profile, posts, activity & lists
├── server.ts                             # Express + Vite + WebSocket server entry point
├── docker-compose.yml                    # Runs backend & frontend containers together
├── package.json
└── vite.config.ts
```

---

## How to Run the Project

### Option 1: Run Locally (Development)

#### Prerequisites
- **Node.js** v22 or later
- **npm** (bundled with Node.js)

#### Steps
1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the full-stack development server (Express API + SQLite migrations + WebSocket server + Vite frontend):
   ```bash
   npm run dev
   ```
3. Open your browser at:
   ```text
   http://localhost:3000
   ```

On startup, `server.ts` automatically:
- Creates `data/social_network.db` and `uploads/`.
- Applies all pending SQL migrations from `backend/pkg/db/migrations/sqlite/` in version order (tracked in `schema_migrations`).
- Seeds an initial demo community when the database is empty.

#### Production Build (Local Node)
```bash
npm run build
NODE_ENV=production npm start
```
You can override the port with `PORT=8080 NODE_ENV=production npm start` (defaults to `3000`).

#### Type Checking
```bash
npm run lint
```

---

### Option 2: Run with Docker (Two Containers)

#### Prerequisites
- **Docker** and **Docker Compose**

#### Start Both Containers with Docker Compose
```bash
docker compose up --build
```

This builds and runs two separate containers:
- **`commons-backend`** (`commons-social-backend:latest`): Runs the Express API, SQLite database (persisted in the `commons_sqlite_data` volume), uploaded images (`commons_uploads` volume), and WebSocket server on port `8080`.
- **`commons-frontend`** (`commons-social-frontend:latest`): Serves the compiled React SPA via Nginx on port `3000` and proxies `/api/`, `/uploads/`, and `/ws` to `commons-backend:8080`.

Open your browser at `http://localhost:3000`.

To stop and remove the containers:
```bash
docker compose down
```
*(Add `-v` to also reset the persisted SQLite database and uploads volumes.)*

#### Build Docker Images Individually
```bash
docker build -f backend/Dockerfile -t commons-social-backend .
docker build -f frontend/Dockerfile -t commons-social-frontend .
```

---

## Preview Accounts

When running against a fresh database, four realistic community accounts are seeded so you can immediately test public/private profiles, follow requests, group invites, join requests, and live chat (or register your own account at any time):

| Name | Email | Password | Profile Type |
| :--- | :--- | :--- | :--- |
| Maya Lin | `maya@commons.social` | `commons123` | Public (Creator of *Urban Sketchers & Architecture*) |
| Marcus Vance | `marcus@commons.social` | `commons123` | Private (Has a pending follow request from Devon) |
| Elena Moretti | `elena@commons.social` | `commons123` | Public (Creator of *Tactile Craft Guild*) |
| Devon Lindqvist | `devon@commons.social` | `commons123` | Public |

---

## API & WebSocket Overview

### REST Endpoints
- **Auth**: `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- **Users & Followers**: `GET /api/users`, `GET /api/users/:id`, `PATCH /api/users/me`, `POST /api/users/:id/follow`, `DELETE /api/users/:id/follow`, `POST /api/followers/:followerId/respond`, `GET /api/followers/my-followers`
- **Posts & Comments**: `GET /api/posts`, `POST /api/posts`, `POST /api/posts/:id/like`, `POST /api/posts/:id/comments`
- **Groups & Events**: `GET /api/groups`, `POST /api/groups`, `GET /api/groups/:id`, `POST /api/groups/:id/request`, `POST /api/groups/:id/invite`, `POST /api/groups/:id/invitation/respond`, `POST /api/groups/:id/requests/:userId/respond`, `POST /api/groups/:id/events`, `POST /api/events/:id/respond`
- **Chats**: `GET /api/chats/contacts`, `GET /api/chats/private/:userId`, `GET /api/chats/groups/:groupId`
- **Notifications**: `GET /api/notifications`, `POST /api/notifications/:id/read`, `POST /api/notifications/read-all`
- **Uploads**: `GET /uploads/:filename`

### WebSocket Events (`/ws`)
- **Client → Server**: `private:message`, `private:read`, `group:message`
- **Server → Client**: `ws:ready`, `presence:update`, `private:message`, `group:message`, `notification:new`, `chat:error`

---

## Security Highlights

- All SQL queries use parameterized prepared statements via `better-sqlite3`.
- Passwords are hashed with `bcryptjs` and never returned in API responses.
- State-changing API routes enforce CSRF checks (`X-Requested-With` / same-origin validation) alongside `HttpOnly` session cookies.
- Uploaded files are verified against JPEG, PNG, and GIF magic-byte signatures, capped at 5 MB, saved with randomized UUID filenames, and served with strict directory confinement (`path.resolve` + `X-Content-Type-Options: nosniff`).
