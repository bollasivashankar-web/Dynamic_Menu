import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Menu,
  LockKeyhole,
  LayoutDashboard,
  ListTree,
  Eye,
  Users,
  KeyRound,
  Settings,
  LogOut,
  Plus,
  Upload,
  ArrowUpRight,
} from "lucide-react";
import {
  api,
  useData,
  useTree,
  flat,
  message,
  client,
  type Item,
  type Role,
  type User,
} from "./api";
import { MenuPreview } from "./MenuPreview";
import { brand, ChangePassword } from "./Account";
import { Editor, type Selection } from "./Editor";
import { canShow } from "./Portal";
import { Rows } from "./Rows";
import { Access } from "./Access";

const sections = {
  Dashboard: LayoutDashboard,
  Menus: ListTree,
  Preview: Eye,
  Roles: Users,
  Permissions: KeyRound,
  Settings,
};
export default function Admin({ user }: { user: User }) {
  const [page, go] = useState(
    new URLSearchParams(location.search).get("view") === "preview"
      ? "Preview"
      : "Menus",
  );
  const group = "main-navigation";
  const [selection, select] = useState<Selection>();
  const [notice, set] = useState("");
  const [error, fail] = useState("");
  const [expanded, expand] = useState(false);
  const admin = user.roles.some(
    (role) => role === "ADMIN" || role === "SUPER_ADMIN",
  );
  const has = (p: string) => user.permissions.includes(p);
  const can = (p: string) => admin && has(p);
  const draft = has("menu.read");
  const tree = useTree(
    group,
    draft,
    JSON.stringify([user.username, user.roles, user.permissions]),
  );
  const restricted =
    (page === "Roles" || page === "Permissions") && !has("role.manage");
  const dashboard = useData<{
    active: number;
    max_depth: number;
  }>(
    "/admin/dashboard",
    group,
    draft && (page === "Dashboard" || page === "Settings"),
  );
  const [audience, setAudience] = useState("");
  const canPreviewRoles = admin && draft && has("role.manage");
  const audiences = useData<Role[]>("/roles", "", canPreviewRoles);
  const chosen = audiences.data?.find((r) => r.role === audience);
  const visitor = audience === "*";
  const previewRoles = visitor ? [] : chosen ? [chosen.role] : user.roles;
  const previewGrants = visitor
    ? []
    : (chosen?.permissions ?? user.permissions);
  const roles = useData<string[]>(
    "/menu-roles",
    "",
    admin && draft && !!selection && !audiences.data,
  );
  const perms =
    useData<string[]>("/permissions", "", !!selection || page === "Permissions")
      .data || [];
  const { items = [], revision = 0, published = 0 } = tree.data || {};
  const all = useMemo(() => flat(items), [items]);

  function visibleLinks(rows: Item[]): Item[] {
    return rows
      .filter((item) => canShow(item, previewGrants, previewRoles))
      .map((item) => ({ ...item, children: visibleLinks(item.children) }));
  }
  function edit(parent: string, item?: Item) {
    select({
      parent,
      item: item && all.find((link) => link.menu_id === item.menu_id),
      revision,
      audience: chosen?.role,
    });
  }
  useEffect(() => {
    const timer = setTimeout(() => set(""), 3500);
    return () => clearTimeout(timer);
  }, [notice]);
  async function write(method: string, url: string, data?: unknown) {
    if (!admin) return;
    fail("");
    try {
      await api.request({
        method,
        url,
        data,
        params: { group },
        headers: { "If-Match": String(selection?.revision ?? revision) },
      });
      select(undefined);
      set(
        url.endsWith("publish")
          ? "Published"
          : method === "delete" && url.startsWith("/roles/")
            ? "Role deleted"
            : method === "delete" && url.startsWith("/users/")
              ? "User deleted"
              : "Changes saved",
      );
      if (url.startsWith("/menus")) {
        await Promise.all(
          ["/menus/tree", "/admin/dashboard"].map((path) =>
            client.invalidateQueries({ queryKey: [path, group] }),
          ),
        );
      } else {
        await client.invalidateQueries();
      }
    } catch (e) {
      fail(message(e));
      tree.refetch();
    }
  }
  return (
    <div className="shell">
      <div className="mast">
        <header className="bar">
          {brand}
          <button
            className="navToggle"
            aria-expanded={expanded}
            aria-controls="sections"
            onClick={() => expand(!expanded)}
          >
            <Menu />
            Navigation
          </button>
          <div className="account">
            <span>
              {user.username}
              <small>
                {user.roles.join(", ").replaceAll("_", " ").toLowerCase()}
              </small>
            </span>
            <button
              className="logout"
              onClick={async () => {
                try {
                  await api.post("/auth/logout");
                  client.clear();
                  location.replace("/");
                } catch (e) {
                  fail(message(e));
                }
              }}
            >
              <LogOut />
              Sign out
            </button>
          </div>
        </header>
        <nav
          aria-label="Workspace"
          id="sections"
          className={expanded ? "expanded" : ""}
        >
          {Object.entries(sections).map(([label, Icon]) => {
            return (
              <button
                key={label}
                aria-current={page === label ? "page" : undefined}
                className={page === label ? "chosen" : ""}
                onClick={() => {
                  go(label);
                  const url = new URL(window.location.href);
                  if (label === "Preview")
                    url.searchParams.set("view", "preview");
                  else url.searchParams.delete("view");
                  window.history.replaceState(window.history.state, "", url);
                  expand(false);
                  fail("");
                }}
              >
                <Icon />
                {label}
              </button>
            );
          })}
        </nav>
      </div>
      <main>
        <article>
          <header className="context">
            <Link target="_blank" to="/">
              View website <ArrowUpRight />
            </Link>
          </header>
          <header className="heading">
            <div>
              <h1>{page}</h1>
              <div className="versions">
                {draft && (
                  <>
                    <span>
                      Draft <b>{revision}</b>
                    </span>
                    <span aria-hidden="true">/</span>
                  </>
                )}
                <span>
                  Published <b>{published}</b>
                </span>
                {!admin && (
                  <span className="readonly">
                    <LockKeyhole />
                    Read only
                  </span>
                )}
              </div>
            </div>
            {page === "Menus" && tree.data && (
              <div className="flex gap-2">
                <button
                  disabled={!can("menu.create") || !draft}
                  className="secondary"
                  onClick={() => edit("")}
                >
                  <Plus /> Add link
                </button>
                <button
                  className="primary"
                  disabled={
                    !can("menu.publish") || !draft || revision === published
                  }
                  onClick={() =>
                    confirm("Publish the entire draft?") &&
                    write("post", "/menus/publish")
                  }
                >
                  <Upload /> Publish
                </button>
              </div>
            )}
          </header>
          {audiences.data && canPreviewRoles && page === "Menus" && (
            <div className="panel pad flex flex-wrap items-center gap-4">
              <label>
                Menu for
                <select
                  value={audience}
                  onChange={(e) => setAudience(e.target.value)}
                >
                  <option value="">All links</option>
                  <option value="*">Public visitors</option>
                  {audiences.data.map((r) => (
                    <option key={r.role} value={r.role}>
                      {r.role}
                    </option>
                  ))}
                </select>
              </label>
              {page === "Menus" && (
                <small>
                  {chosen
                    ? "New links start with " +
                      chosen.role +
                      " selected. Changes to shared links affect every audience."
                    : visitor
                      ? "Showing public links. New links are public by default."
                      : "Choose a role to view its menu and add links for that role."}
                </small>
              )}
            </div>
          )}
          {page === "Settings" && <ChangePassword username={user.username} />}
          {notice && <div role="status">{notice}</div>}
          {error && (
            <button role="alert" onClick={() => fail("")}>
              {error} ×
            </button>
          )}
          {restricted ? (
            <section className="panel pad restricted">
              <LockKeyhole />
              <h2>Access restricted</h2>
              <p>Your role does not have access to {page.toLowerCase()}</p>
            </section>
          ) : tree.error ? (
            <p role="alert">{message(tree.error)}</p>
          ) : !tree.data ? (
            <p>Loading…</p>
          ) : (
            <>
              {page === "Dashboard" && (
                <section className="stats">
                  {[
                    ["All links", all.length],
                    [
                      "Enabled",
                      dashboard.data?.active ??
                        all.filter((i) => i.is_active).length,
                    ],
                    ["Published version", published],
                  ].map(([label, value]) => (
                    <div className="panel pad" key={label}>
                      <small>{label}</small>
                      <h1>{value}</h1>
                    </div>
                  ))}
                </section>
              )}
              {page === "Menus" && (
                <Rows
                  key={audience}
                  filtered={!!audience}
                  items={chosen || visitor ? visibleLinks(items) : items}
                  can={(p) =>
                    draft &&
                    can(p) &&
                    (!audience ||
                      !["menu.delete", "menu.reorder", "menu.move"].includes(p))
                  }
                  edit={edit}
                  write={write}
                />
              )}
              {selection && admin && draft && (
                <Editor
                  selection={selection}
                  items={all}
                  roles={audiences.data?.map((r) => r.role) ?? roles.data}
                  permissions={perms}
                  close={() => select(undefined)}
                  save={(body) =>
                    write(
                      selection.item ? "put" : "post",
                      "/menus" +
                        (selection.item ? "/" + selection.item.menu_id : ""),
                      body,
                    )
                  }
                />
              )}
              {page === "Preview" &&
                (canPreviewRoles && !audiences.data ? (
                  <section className="panel pad">
                    <h2>Preview as</h2>
                    {audiences.isError ? (
                      <>
                        <p role="alert">Could not load roles.</p>
                        <button
                          className="secondary"
                          onClick={() => audiences.refetch()}
                        >
                          Retry loading roles
                        </button>
                      </>
                    ) : (
                      <p role="status">Loading roles...</p>
                    )}
                  </section>
                ) : (
                  <MenuPreview
                    items={items}
                    user={user}
                    initial={audience}
                    available={canPreviewRoles ? audiences.data : undefined}
                  />
                ))}
              {(page === "Roles" || page === "Permissions") && (
                <fieldset disabled={!can("permission.manage")}>
                  <Access
                    currentUser={user.username}
                    all={perms}
                    users={page === "Roles"}
                    write={write}
                  />
                </fieldset>
              )}
              {page === "Settings" && (
                <section className="panel pad">
                  <h2>Workspace settings</h2>
                  <p>
                    Maximum depth · {dashboard.data?.max_depth ?? "Restricted"}
                  </p>
                  <p>Live updates enabled · 30 second refresh fallback</p>
                </section>
              )}
            </>
          )}
        </article>
      </main>
    </div>
  );
}
