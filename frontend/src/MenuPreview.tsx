import { useRef, useState } from "react";
import type { Item, Role, User } from "./api";
import { DynamicMenu, PageBody } from "./DynamicMenu";
import { publicPages } from "./Portal";

export function MenuPreview({
  items,
  user,
  available,
  initial,
}: {
  items: Item[];
  user: User;
  available?: Role[];
  initial: string;
}) {
  const [selected, setSelected] = useState(initial);
  const active = available?.find((r) => r.role === selected);
  const roles = available ? (active ? [active.role] : []) : user.roles;
  const grants = available ? (active?.permissions ?? []) : user.permissions;
  const [pageId, setPageId] = useState<string>();
  const content = useRef<HTMLDivElement>(null);
  const pages = publicPages(items, grants, roles, true);
  const page = pages.find((item) => item.menu_id === pageId);
  return (
    <section className="panel pad">
      {available && (
        <label className="block mb-6 max-w-xs">
          Preview as
          <select
            value={active?.role ?? ""}
            onChange={(e) => {
              setSelected(e.target.value);
              setPageId(undefined);
            }}
          >
            <option value="">Public visitors</option>
            {available.map(({ role }) => (
              <option key={role} value={role}>
                {role}
              </option>
            ))}
          </select>
        </label>
      )}
      {pages.length ? (
        <>
          <h2>Top navigation</h2>
          <DynamicMenu
            key={selected}
            items={items}
            roles={roles}
            grants={grants}
            preview={{
              current: page?.menu_id,
              select: (item) => {
                setPageId(item.menu_id);
                content.current?.focus({ preventScroll: true });
              },
            }}
          />
          <div
            id="preview-content"
            className="website previewContent"
            ref={content}
            tabIndex={-1}
            aria-live="polite"
          >
            {page ? (
              <PageBody page={page} title={page.title}>
                {page.menu_type === "external" ? (
                  <p>External destination: {page.path}</p>
                ) : (
                  !page.description && (
                    <p>No page description has been added.</p>
                  )
                )}
              </PageBody>
            ) : (
              <p>Select a menu link to preview its content here.</p>
            )}
          </div>
        </>
      ) : (
        <p>No links are visible for this selection.</p>
      )}
    </section>
  );
}
