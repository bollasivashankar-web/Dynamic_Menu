# AI Knowledge architecture

The public website and admin workspace share a React application. The browser loads the editing tools when an authenticated user opens the workspace. Nginx serves the frontend and forwards API requests and server-sent events to FastAPI.

```mermaid
flowchart TD
    Browser --> Nginx
    Nginx -->|HTML and JS| Public[Public routes and account forms]
    Public -->|Authenticated workspace| Admin[Admin and preview]
    Nginx -->|REST and SSE| API[FastAPI]
    API --> Auth[Sessions and authorization]
    API --> Access[Accounts and roles]
    API --> Menus[Menu service]
    Menus --> Tree[Hierarchy and visibility]
    Menus --> Redis
    Auth --> Store
    Access --> Store
    Menus --> Store
    Store --> DynamoDB
```

## From login to a visible menu

1. The browser checks `/api/v1/auth/status`. A renewable session triggers a refresh and one retry. A revoked session returns a guest view. Protected APIs still require a valid session.
2. The server reads current role assignments and combines their permissions. Changing menus requires an administrator role and the permission for that action.
3. The public tree uses the published snapshot. Redis holds the shared snapshot for up to five minutes. A missing, unreadable or malformed cache entry falls back to DynamoDB. The server filters the rows for the current request before returning links.
4. A link must be enabled and visible. A restricted link needs at least one matching role and all required permissions. A hidden parent hides its branch. Frontend search and preview use the same visibility rules.
5. Preview uses the draft when the account has draft access. Switching the dropdown changes the displayed audience only. It never changes the signed-in account.

## Save, publish and recover

Each deployment serves one tenant. Each navigation group has a strongly consistent head with separate draft and live pointers. Writers stage a new immutable snapshot, then atomically check the expected revision, switch the pointer and record the audit event. A stale writer receives 409. Publishing records a release and switches the live pointer. Rollback restores a previous snapshot as a new release and resets the draft.

The browser listens for revision changes over SSE and also polls every 30 seconds. Nginx resolves the API service through Docker DNS so container replacement does not require a fixed address.

## Operational limits

Full snapshots make write cost grow with menu size. Failed writes can leave unreferenced snapshots. A retention job must preserve draft, live and historical release references before collecting unused snapshots. Each SSE connection polls the server-side revision, so measure database traffic under realistic concurrency before scaling.
