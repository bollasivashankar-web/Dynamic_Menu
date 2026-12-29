import { useState } from "react";
import { Link } from "react-router-dom";
import { api, client, message } from "./api";

export const brand = <div className="brand">AI Knowledge</div>;
export function Login({
  signup = false,
  signupEnabled,
}: {
  signup?: boolean;
  signupEnabled?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, set] = useState("");
  return (
    <main className="login">
      <form
        className="panel pad"
        onSubmit={async (e) => {
          e.preventDefault();
          const { username, password, confirm } = Object.fromEntries(
            new FormData(e.currentTarget),
          );
          if (signup && password !== confirm)
            return set("Passwords do not match");
          set("");
          setBusy(true);
          try {
            if (signup) {
              await api.post("/auth/signup", { username, password });
              location.replace("/admin/login?created");
              return;
            }
            await api.post("/auth/login", {
              username,
              password,
            });
            location.replace("/admin");
          } catch (err) {
            setBusy(false);
            set(message(err));
          }
        }}
      >
        {brand}
        <h1>{signup ? "Create account" : "Sign in"}</h1>
        {signup && (
          <p>
            Use letters, numbers, underscores or hyphens for your username.
            Choose a password with at least 8 characters.
          </p>
        )}
        {!signup && location.search === "?created" && (
          <p role="status">Account created. Sign in to continue.</p>
        )}
        {location.search === "?changed" && (
          <p>Password changed. Sign in with your new password.</p>
        )}
        <label>
          Username
          <input
            name="username"
            maxLength={64}
            pattern={signup ? "[a-zA-Z0-9_\\x2D]+" : undefined}
            required
            autoComplete="username"
          />
        </label>
        <label>
          Password
          <input
            name="password"
            required
            type="password"
            minLength={signup ? 8 : 1}
            maxLength={256}
            autoComplete={signup ? "new-password" : "current-password"}
          />
        </label>
        {signup && (
          <label>
            Confirm password
            <input
              name="confirm"
              type="password"
              required
              minLength={8}
              maxLength={256}
              autoComplete="new-password"
            />
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy}>
          {signup ? "Create account" : "Sign in"}
        </button>
        {signup ? (
          <Link to="/admin/login">Already have an account? Sign in</Link>
        ) : (
          signupEnabled && <Link to="/signup">Create account</Link>
        )}
        <Link to="/">Back to website</Link>
      </form>
    </main>
  );
}
export function ChangePassword({ username }: { username: string }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  return (
    <form
      className="panel pad"
      onSubmit={async (event) => {
        event.preventDefault();
        const fields = Object.fromEntries(new FormData(event.currentTarget));
        if (fields.new_password !== fields.confirm_password)
          return setError("New passwords do not match");
        setBusy(true);
        setError("");
        try {
          await api.post("/auth/change-password", fields);
          client.clear();
          location.replace("/admin/login?changed");
        } catch (err) {
          setError(message(err));
          setBusy(false);
        }
      }}
    >
      <h2>Change password</h2>
      <p>Changing the password for {username} signs you out on every device.</p>
      <p>Use 8 to 256 characters for your new password.</p>
      <div className="max-w-md">
        <label>
          Current password
          <input
            type={show ? "text" : "password"}
            name="current_password"
            autoComplete="current-password"
            required
            maxLength={256}
          />
        </label>
        <label>
          New password
          <input
            type={show ? "text" : "password"}
            name="new_password"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={256}
          />
        </label>
        <label>
          Confirm new password
          <input
            type={show ? "text" : "password"}
            name="confirm_password"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={256}
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={show}
            onChange={(e) => setShow(e.target.checked)}
          />{" "}
          Show passwords
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy}>
          {busy ? "Saving…" : "Change password"}
        </button>
      </div>
    </form>
  );
}
