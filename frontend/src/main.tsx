import { createRoot } from "react-dom/client";
import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, Link, Navigate } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { client, useData, type User } from "./api";
import { brand, Login } from "./Account";
import { Website } from "./DynamicMenu";
import "./style.css";

const Admin = lazy(() => import("./Admin"));
const guestPermissions: string[] = [];
function App() {
  const me = useData<{ user: User | null; signup_enabled: boolean }>(
    "/auth/status",
    "",
  );
  const queryGroup = new URLSearchParams(location.search).get("group");
  const group =
    queryGroup && /^[a-zA-Z0-9_-]{1,64}$/.test(queryGroup)
      ? queryGroup
      : "main-navigation";
  const user = me.error ? undefined : me.data?.user;
  const signupEnabled = me.data?.signup_enabled;

  if (
    me.isLoading &&
    (location.pathname.startsWith("/admin") || location.pathname === "/signup")
  )
    return <p>Loading…</p>;
  return (
    <Routes>
      <Route
        path="/signup"
        element={
          user ? (
            <Navigate to="/admin" replace />
          ) : signupEnabled ? (
            <Login key="signup" signup />
          ) : (
            <main className="login">
              <section className="panel pad">
                {brand}
                <h1>Registration unavailable</h1>
                <p>New accounts cannot be created right now.</p>
                <Link to="/admin/login">Sign in</Link>
                <Link to="/">Back to website</Link>
              </section>
            </main>
          )
        }
      />
      <Route
        path="/admin/login"
        element={
          user ? (
            <Navigate to="/admin" replace />
          ) : (
            <Login signupEnabled={signupEnabled} />
          )
        }
      />
      <Route
        path="/admin/*"
        element={
          user ? (
            <Suspense fallback={<p>Loading workspace...</p>}>
              <Admin key={user.username} user={user} />
            </Suspense>
          ) : (
            <Navigate to="/" replace />
          )
        }
      />
      <Route
        path="*"
        element={
          <Website
            group={group}
            roles={user?.roles}
            signupEnabled={signupEnabled}
            signedIn={!!user}
            grants={user?.permissions ?? guestPermissions}
          />
        }
      />
    </Routes>
  );
}
createRoot(document.getElementById("root")!).render(
  <BrowserRouter>
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>
  </BrowserRouter>,
);
