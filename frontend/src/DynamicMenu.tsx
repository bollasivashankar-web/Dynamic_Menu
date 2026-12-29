import { canShow, Help, PageSearch, publicPages } from "./Portal";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useMemo, useState } from "react";
import { Menu, ChevronDown, ArrowUpRight } from "lucide-react";
import { DynamicIcon, iconNames } from "lucide-react/dynamic";
import { type Item, useTree } from "./api";
const icons = new Map(iconNames.map((name) => [name as string, name]));
type Preview = { current?: string; select: (item: Item) => void };
function LinkItem({
  item,
  grants,
  roles,
  preview,
}: {
  item: Item;
  preview?: Preview;
  grants: string[];
  roles?: string[];
}) {
  const [open, set] = useState(false);

  const children = item.children.filter((child) =>
    canShow(child, grants, roles),
  );
  const icon = icons.get(item.icon);
  const label = (
    <>
      {icon && <DynamicIcon name={icon} />} {item.title}
    </>
  );
  return (
    <li
      onKeyDown={(e) => {
        if (e.key === "Escape") set(false);
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) set(false);
      }}
    >
      <div>
        {preview ? (
          <a
            href="#preview-content"
            aria-current={preview.current === item.menu_id ? "page" : undefined}
            className={preview.current === item.menu_id ? "active" : undefined}
            onClick={(event) => {
              event.preventDefault();
              preview.select(item);
            }}
          >
            {label}
          </a>
        ) : item.menu_type === "internal" ? (
          <NavLink end to={item.path} target={item.target} rel="noopener">
            {label}
          </NavLink>
        ) : (
          <a href={item.path} target={item.target} rel="noopener noreferrer">
            {label}
          </a>
        )}
        {children.length > 0 && (
          <button
            aria-label={"Expand " + item.title}
            aria-expanded={open}
            onClick={() => set(!open)}
          >
            <ChevronDown />
          </button>
        )}
      </div>
      {open && (
        <ul>
          {children.map((i) => (
            <LinkItem
              preview={preview}
              key={i.menu_id}
              item={i}
              grants={grants}
              roles={roles}
            />
          ))}
        </ul>
      )}
    </li>
  );
}
export function DynamicMenu({
  items,
  grants,
  roles,
  preview,
}: {
  items: Item[];
  grants: string[];
  roles?: string[];
  preview?: Preview;
}) {
  const [open, set] = useState(false);
  return (
    <nav
      aria-label={preview ? "Preview navigation" : "Website navigation"}
      onClick={(e) => {
        if (e.target instanceof Element && e.target.closest("a")) set(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          set(false);
          e.currentTarget.querySelector<HTMLButtonElement>(".mobile")?.focus();
        }
      }}
      className={"dynamic " + (open ? "opened" : "")}
    >
      <button
        className="mobile"
        aria-expanded={open}
        onClick={() => set(!open)}
      >
        <Menu /> {preview ? "Preview menu" : "Navigation"}
      </button>
      <ul>
        {items
          .filter((item) => canShow(item, grants, roles))
          .map((i) => (
            <LinkItem
              preview={preview}
              key={i.menu_id}
              item={i}
              grants={grants}
              roles={roles}
            />
          ))}
      </ul>
    </nav>
  );
}
export function PageContent({ text }: { text: string }) {
  return text.split(/\n\s*\n/).map((block, index) => {
    if (block.startsWith("## ")) return <h2 key={index}>{block.slice(3)}</h2>;
    const lines = block.split("\n");
    if (
      lines.length > 1 &&
      lines.every((line, i) => line.startsWith(i + 1 + ". "))
    )
      return (
        <ol key={index}>
          {lines.map((line, i) => (
            <li key={i}>{line.slice(line.indexOf(" ") + 1)}</li>
          ))}
        </ol>
      );
    const link = block.match(/^\[([^\]\n]+)\]\((https:\/\/[^\s()\\]+)\)$/);
    const url = link && URL.canParse(link[2]) ? new URL(link[2]) : null;
    if (link && url && !url.username && !url.password)
      return (
        <a
          key={index}
          className="resource"
          href={link[2]}
          target="_blank"
          rel="noopener noreferrer"
        >
          {link[1]}
          <ArrowUpRight aria-hidden="true" />
        </a>
      );
    return <p key={index}>{block}</p>;
  });
}
export function Website({
  signedIn,
  signupEnabled,
  group,
  grants,
  roles,
}: {
  signedIn: boolean;
  signupEnabled?: boolean;
  group: string;
  grants: string[];
  roles?: string[];
}) {
  const tree = useTree(group, false, JSON.stringify([roles, grants]));
  const location = useLocation();
  const items = tree.data?.items || [];
  const pages = useMemo(
    () => publicPages(items, grants, roles),
    [items, grants, roles],
  );
  const page = pages.find((p) => p.path === location.pathname);
  const title =
    page?.title ??
    (tree.isError
      ? "Navigation unavailable"
      : tree.isLoading
        ? "Loading…"
        : location.pathname === "/"
          ? "Welcome"
          : "Page unavailable");
  return (
    <div className="website">
      <a className="skipLink" href="#content">
        Skip to content
      </a>
      <header>
        <Link to="/" className="brand">
          AI Knowledge
        </Link>
        <DynamicMenu
          key={location.pathname}
          items={items}
          grants={grants}
          roles={roles}
        />
        <div className="headerActions">
          <PageSearch pages={pages} />
          {signedIn ? (
            <Link to="/admin">Account</Link>
          ) : (
            <>
              <Link to="/admin/login">Login</Link>
              {signupEnabled && (
                <Link className="primary" to="/signup">
                  Sign up
                </Link>
              )}
            </>
          )}
        </div>
      </header>
      <main id="content" tabIndex={-1}>
        <PageBody page={page} title={title}>
          {tree.data?.items.length === 0 && <p>No public links available.</p>}
          {tree.isError && (
            <button onClick={() => tree.refetch()}>
              Retry loading navigation
            </button>
          )}
        </PageBody>
      </main>
    </div>
  );
}

export function PageBody({
  page,
  title,
  children,
}: {
  page?: Item;
  title: string;
  children?: React.ReactNode;
}) {
  const description = page?.description || "";
  const first = description.split(/\n\s*\n/, 1)[0];
  const lead = first.length <= 120 && !/^(## |\[)/.test(first) ? first : "";
  const body = description.slice(lead.length).trim();
  return (
    <>
      <div className="banner">
        {lead && <div>{title}</div>}
        <h1>{lead || title}</h1>
      </div>
      <div className="reading">
        <section>
          {body && <PageContent text={body} />}
          {children}
        </section>
        {page && <Help />}
      </div>
    </>
  );
}
