import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Search, X, BookOpen, ChevronDown } from "lucide-react";
import type { Item } from "./api";

export function canShow(item: Item, grants: string[], roles?: string[]) {
  return (
    item.is_visible &&
    item.is_active &&
    (!item.allowed_roles?.length ||
      item.allowed_roles.some((role) => roles?.includes(role))) &&
    item.required_permissions.every((p) => grants.includes(p))
  );
}

export function publicPages(
  items: Item[],
  grants: string[],
  roles?: string[],
  includeExternal = false,
): Item[] {
  const pages: Item[] = [];
  function visit(item: Item) {
    if (!canShow(item, grants, roles)) return;
    if (includeExternal || item.menu_type === "internal") pages.push(item);
    item.children.forEach(visit);
  }
  items.forEach(visit);
  return pages;
}

export function PageSearch({ pages }: { pages: Item[] }) {
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const index = useMemo(
    () =>
      pages.map((page) => ({
        page,
        text: (page.title + " " + page.description).toLowerCase(),
      })),
    [pages],
  );
  const matches = term ? index.filter(({ text }) => text.includes(term)) : [];
  return (
    <div
      className="pageSearch"
      role="search"
      onKeyDown={(e) => {
        if (e.key === "Escape") setQuery("");
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setQuery("");
      }}
    >
      <Search aria-hidden="true" />
      <input
        type="search"
        aria-label="Search AI Knowledge"
        placeholder="Search pages"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {term && (
        <div className="matches">
          <div role="status">
            {matches.length
              ? matches.length +
                " matching " +
                (matches.length === 1 ? "page" : "pages")
              : "No matching pages"}
            <button aria-label="Clear search" onClick={() => setQuery("")}>
              <X />
            </button>
          </div>
          {matches.map(({ page }) => (
            <Link
              key={page.menu_id}
              to={page.path}
              onClick={() => setQuery("")}
            >
              {page.title}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

const guides = [
  [
    "How do I write a useful prompt?",
    "Give the model a task, a source and a format. Try this with a short article you know well.",
    "Summarize this article for a first-year student in three bullets. Quote one sentence from the article to support each bullet.",
  ],
  [
    "Which model should I use?",
    "Start with the input. A scanned receipt needs a model that accepts images. A typed invoice may only need a text model. Try both on five examples with known answers and compare mistakes, time and cost.",
  ],
  [
    "Can I trust an AI summary?",
    "Pick a number, date or name from the summary. Find it in the original document and read the sentence around it. A model can copy the right number and still attach it to the wrong year.",
  ],
  [
    "What can I share safely?",
    "Practise with fictional examples. Replace names and account numbers with labels like Customer A. Keep passwords, private keys and confidential files out of prompts.",
  ],
];
export function Help() {
  return (
    <aside className="help">
      <h2>
        <BookOpen />
        AI quick guides
      </h2>
      {guides.map(([question, answer, example]) => (
        <details key={question}>
          <summary>
            {question}
            <ChevronDown />
          </summary>
          <p>{answer}</p>
          {example && <blockquote>{example}</blockquote>}
        </details>
      ))}
    </aside>
  );
}
