# AI Knowledge | Dynamic Menu Management System

Manage navigation groups in a React workspace. Create links, nest or reorder branches, edit permissions and preview drafts before publishing. A separate website renders the current published tree. No starter links are inserted. Internal destinations render a basic page using the title and description. Integrate DynamicMenu into your own route components for richer pages.

## Start from VS Code with AWS DynamoDB

Docker Compose defaults to the **DynamicMenuDev** table in **us-east-1**.
The table must already exist. Normal startup never seeds accounts or publishes menus.
AWS usage charges apply. Use a dedicated, table-scoped temporary AWS profile
named customer-app. See [deployment](docs/deployment.md) for IAM permissions.

Use Docker Desktop with Linux containers, recent Compose v2 or later, Python
3.11+ and AWS CLI v2. Open this folder in VS Code. From PowerShell, generate
local secrets once if there is no .env. The existing installation already has it.

```powershell
if (!(Test-Path .env)) {
  function New-MenuSecret {
    $buffer = New-Object byte[] 36
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($buffer)
    [Convert]::ToBase64String($buffer)
  }
  (Get-Content .env.example) -replace '^JWT_SECRET=$',("JWT_SECRET="+(New-MenuSecret)) -replace '^ADMIN_PASSWORD=$',("ADMIN_PASSWORD="+(New-MenuSecret)) | Set-Content -Encoding ascii .env
}
aws login --profile customer-app
python start-aws.py --watch
```

After signing in you can press **Ctrl+Shift+B** in VS Code instead of running
the Python command. Keep the task running to refresh temporary credentials.
Open [the website](http://localhost:8080/) or [sign in](http://localhost:8080/admin/login)
with your migrated credentials. Use the same hostname throughout a session.
Port 8081 is retired. The bootstrap password in .env does not reset any account.

The launcher uses docker compose up -d --build --wait. While a session is valid,
you can also run `docker compose up -d --build` directly. The launcher writes a
temporary credential file outside the repo under %LOCALAPPDATA%/AI-Knowledge/docker-session
(or ~/AI-Knowledge/docker-session). Protect this directory. Only the API mounts
it read-only. If AWS login expires, sign in again and rerun the task. Stop the
task with Ctrl+C and use `docker compose down` to stop the stack. The DynamoDB
table remains in AWS. No automatic fallback to local storage occurs.

## Edit navigation

1. Select a group or use + to name a new one. Its first save registers it.
2. Choose Add link. Give it a title, slug and internal path or absolute HTTPS address. Icons use Lucide names. Use the row + button for children.
3. Drag a grip to a sibling position or onto ↳ to nest. Alternatively edit Parent and Position. A branch moves as a unit. When deleting a branch choose promote or recursive and confirm.
4. Check Preview and Publish. Open View website in a separate tab. Use a private window for anonymous visibility. The rollback API restores both live navigation and draft. Unsaved edits and the prior working draft are not merged.

## Optional local database

Stop the AWS task and stack first. Run `docker compose -f compose.local.yml up -d --build`
and use http://127.0.0.1:8080/. This separate stack uses the original named volume.
To return to AWS, run `docker compose -f compose.local.yml stop` then Ctrl+Shift+B.
The two databases do not sync. Never remove the volume if you need local data.

## Create an account

Choose [Sign up](http://127.0.0.1:8080/signup) or select **Create account** on the login page. Use a username with 1–64 letters (A–Z, a–z), digits, underscores or hyphens and a password with 8–256 characters. Confirm the password and sign in.

Public registration assigns MEMBER with no grants. Members can view published public pages and change their own passwords. Keep MEMBER permissions empty or registration will pause. Assign another role to individual accounts under Roles if needed. If MEMBER is missing or has permissions, signup links are hidden and the direct signup page explains that registration is unavailable. To resume registration, create MEMBER with no permissions under Permissions.

## Manage menus by role

Admins with menu.read and role.manage can use **Menus → Menu for** to see public visitors or one role at a time. Select a role before adding a link to preselect that audience. Switch to **Preview** to check the same role in the top navigation. Under **Preview → Preview as**, select one role from the dropdown or choose **Public visitors**. The top navigation updates immediately. The selector only changes the view. It does not grant access or change your account.

These are views of one shared tree. Edit a shared link once to update every audience. For different destinations or labels, create separate links with distinct slugs and audiences. Use **All links** for reordering and deletion. **Publish** publishes the entire draft across roles.

## Show a link to multiple roles

In Menus, add or edit a link and open **Visible to roles**. Check MEMBER and EDITOR to show it to either role. Include ADMIN or SUPER_ADMIN if they should also see the published link. Leave all roles unchecked to remove the role restriction. Existing links default to no role restriction.

**Required permissions** still requires every checked permission. Each ancestor must be visible to the same user. Save the draft, check Preview as your own role, then publish. Changing the audience does not grant editing rights or protect a separate destination API. Under **Roles**, expand a username, select one or more roles and choose **Save roles**. The user gets the union of those permissions. For example, a MEMBER + VIEWER account can see a MEMBER parent and its VIEWER child. Removing either role hides the child. Users still need ADMIN or SUPER_ADMIN and the relevant permission to modify menus. Only authorized administrators with role.manage and permission.manage can assign roles. Self-assignment and changes to SUPER_ADMIN are blocked.

The API accepts a list in `roles` when updating a user. Include the current version. Legacy single-role accounts and requests using `role` remain supported. Refresh an open page to see changes immediately or wait for the next 30-second refresh.

## Delete a user

In **Roles**, expand the username, select **Delete user** and confirm. This removes the account and invalidates its sessions. It does not delete menus, role definitions or historical audit records. A version marker remains for the username so old requests cannot affect a replacement account. The username can be registered again. You cannot delete yourself or a SUPER_ADMIN. Deletion requires an administrator with both role.manage and permission.manage.

## Delete a role

In **Permissions**, expand the role, choose **Delete role** and confirm its name. Only SUPER_ADMIN is protected. Deleted roles stay deleted after restarts. Deleting MEMBER pauses signup until you recreate MEMBER with no permissions. Remove assignments under **Roles** and replace the role in any draft or published menus first. Keep the intended audience restricted when replacing a role. Publish changes to remove live references. A rollback that needs a missing role is blocked.

## Development and testing

Use Python 3.12 and Node 24+ with npm. Keep .env as above. Start in the repository root. Development Vite uses 5173 and proxies to 8000. The Compose web and API pair use 8080 and 8010.

```powershell
docker compose -f compose.local.yml up -d db redis
py -3.12 -m venv .venv
$env:Path=(Resolve-Path .venv/Scripts).Path+';'+$env:Path
python -m pip install -r backend/requirements-dev.txt -c backend/constraints.txt
Set-Location backend
python -m app.auth
python -m pytest -q
ruff check .
Set-Location ../frontend
npm.cmd ci
npm.cmd test
npm.cmd run build
npm.cmd run e2e
```

Playwright uses installed Edge and launches its own API and Vite on dedicated ports 8029 and 5189. To use Chromium run `npx.cmd playwright install chromium` and set `$env:BROWSER_CHANNEL='chromium'`. Pytest creates and deletes a randomized TestMenus table on localhost. Browser tests write to a random tenant in MenuBrowserTests on localhost. Redis DB 1 is reserved for tests.

Run manually in two separate terminals from root after tests.

```powershell
Set-Location backend
../.venv/Scripts/python -m uvicorn main:app --reload --host 127.0.0.1 --port 8000
```
```powershell
Set-Location frontend
npm.cmd run dev -- --host 127.0.0.1 --strictPort
```

Visit http://127.0.0.1:5173/ for the public menu. Choose Sign in to open the workspace. Signed-out visits to /admin return to the homepage. Only compose.local.yml forces local endpoints. In native development set REDIS_URL empty to disable caching.

## Project map

| Location | Responsibility |
|---|---|
| backend/main.py | FastAPI application, CORS, errors, request logging, health |
| backend/app/auth.py | Argon2, JWT rotation, session revocation, RBAC and bootstrap |
| backend/app/access.py | Role grants, assignments and protected user and role changes |
| backend/app/policy.py | Shared field types, permission names and initial role definitions |
| backend/app/tree.py | Pydantic contracts and hierarchy algorithms |
| backend/app/api.py | Versioned routes and SSE |
| backend/app/service.py | Drafts, publication, cache, snapshots and audit |
| backend/app/store.py | Boto3 repository and table provisioning |
| frontend/src/main.tsx | Session state, public routes and lazy loading of the workspace |
| frontend/src/Account.tsx | Signup, login and password changes |
| frontend/src/Admin.tsx and MenuPreview.tsx | Workspace actions and role-filtered previews |
| frontend/src | React, TypeScript, Tailwind, Query, Axios, dnd-kit, React Hook Form, Zod, Lucide and React Router |
| backend/tests, frontend/src/menu.test.tsx, frontend/e2e | pytest, Vitest/Testing Library, Playwright |
| infrastructure, docker-compose.yml | IAM template and local services |

See [architecture](docs/architecture.md), [database](docs/database-design.md), [API](docs/api-documentation.md), [security](docs/security.md), [AWS and environment](docs/deployment.md) and [audit](docs/audit.md).

## Troubleshooting

- Startup failure – run `docker compose logs api` and verify Docker Desktop and AWS login. For tests use DynamoDB Local on port 8100 and Redis on 6381.
- 401 or 403 – check origin, cookies, username and role. Login is limited to 30 attempts per source per minute. Behind an untrusted proxy that counter may be shared.
- 409 – close any stale editor, load the latest draft and reapply the change. Never force the revision.
- 422 – check URL type, slug, parent, depth and If-Match. If public links are missing check publication, visibility, activation and permissions on every ancestor.
- SSE delayed – disable proxy buffering, check /api/v1/events and allow long connections. The client also polls every 30 seconds in active tabs.
