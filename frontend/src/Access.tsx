import { useState } from "react";
import { type Role, type Person, useData } from "./api";
type Write = (method: string, path: string, data?: unknown) => void;
function Grants({
  role,
  all,
  write,
}: {
  role: Role;
  all: string[];
  write: Write;
}) {
  return (
    <details className="panel pad">
      <summary>
        {role.role} · {role.permissions.length} permissions
      </summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          write("put", "/roles/" + role.role + "/permissions", {
            version: role.version,
            permissions: new FormData(e.currentTarget).getAll("p"),
          });
        }}
      >
        {all.map((p) => (
          <label key={p}>
            <input
              type="checkbox"
              name="p"
              value={p}
              defaultChecked={role.permissions.includes(p)}
            />{" "}
            {p}
          </label>
        ))}
        <div className="flex items-center gap-4">
          <button disabled={role.role === "SUPER_ADMIN"}>Update grants</button>
          {role.role !== "SUPER_ADMIN" && (
            <button
              type="button"
              className="text-red-700"
              onClick={() => {
                if (
                  confirm(
                    "Delete role " +
                      role.role +
                      "? This cannot be undone." +
                      (role.role === "MEMBER"
                        ? " Signup will pause until MEMBER is recreated with no permissions."
                        : ""),
                  )
                )
                  write(
                    "delete",
                    "/roles/" + role.role + "?version=" + role.version,
                  );
              }}
            >
              Delete role
            </button>
          )}
        </div>
      </form>
    </details>
  );
}
function UserRoles({
  person,
  roles,
  write,
  currentUser,
}: {
  person: Person;
  roles: Role[];
  write: Write;
  currentUser: string;
}) {
  const [selected, setSelected] = useState(person.roles);
  const locked =
    person.username === currentUser || person.roles.includes("SUPER_ADMIN");
  const changed =
    selected.length !== person.roles.length ||
    selected.some((role) => !person.roles.includes(role));
  return (
    <details className="panel pad">
      <summary>
        {person.username} · {person.roles.join(", ")}
      </summary>
      {locked ? (
        <p>Protected account</p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (
              selected.length &&
              changed &&
              confirm("Save roles for " + person.username + "?")
            )
              write("put", "/users/" + person.username, {
                username: person.username,
                version: person.version,
                roles: selected,
              });
          }}
        >
          {roles
            .filter((r) => r.role !== "SUPER_ADMIN")
            .map(({ role }) => (
              <label key={role}>
                <input
                  type="checkbox"
                  checked={selected.includes(role)}
                  onChange={(e) =>
                    setSelected(
                      e.target.checked
                        ? [...selected, role]
                        : selected.filter((r) => r !== role),
                    )
                  }
                />{" "}
                {role}
              </label>
            ))}
          {!selected.length && <p role="alert">Select at least one role.</p>}
          <div className="flex items-center gap-4">
            <button className="primary" disabled={!changed || !selected.length}>
              Save roles
            </button>
            <button
              type="button"
              className="text-red-700"
              onClick={() => {
                if (
                  confirm(
                    "Permanently delete user " +
                      person.username +
                      "? They will lose access immediately. This cannot be undone.",
                  )
                )
                  write(
                    "delete",
                    "/users/" + person.username + "?version=" + person.version,
                  );
              }}
            >
              Delete user
            </button>
          </div>
        </form>
      )}
    </details>
  );
}
export function Access({
  currentUser,
  all,
  write,
  users,
}: {
  all: string[];
  write: Write;
  currentUser: string;
  users: boolean;
}) {
  const roles = useData<Role[]>("/roles", "");
  const people = useData<Person[]>("/users", "", users);
  const [name, set] = useState("");
  if (roles.error || people.error)
    return <p role="alert">Access unavailable</p>;
  const available = roles.data;
  if (!available || (users && !people.data)) return <p>Loading…</p>;
  return users ? (
    <section>
      <p>
        Choose a user to assign roles. Users see links for any assigned role and
        receive the combined permissions.
      </p>
      {people.data?.map((person) => (
        <UserRoles
          key={person.username + ":" + person.version}
          person={person}
          roles={available}
          currentUser={currentUser}
          write={write}
        />
      ))}
    </section>
  ) : (
    <>
      <form
        className="panel pad flex gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          write("post", "/roles", { role: name, permissions: [] });
          set("");
        }}
      >
        <input
          placeholder="Custom role name"
          required
          pattern={"[A-Za-z0-9_\\-]+"}
          value={name}
          onChange={(e) => set(e.target.value)}
        />
        <button className="primary">Create role</button>
      </form>
      {available.map((r) => (
        <Grants key={JSON.stringify(r)} role={r} all={all} write={write} />
      ))}
    </>
  );
}
