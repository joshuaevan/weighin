// Orgs > projects > collections, and one shared Group > Category list used by every project.
import type { DB } from "./db.ts";
import { tx } from "./db.ts";

export class TaxonomyError extends Error {
  status = 400;
}

const now = () => new Date().toISOString();

export const slugify = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);

export type Category = { slug: string; grp: string; name: string; sort: number };
export type Project = { slug: string; name?: string; color?: string; org?: string; merged_into?: string; created: string };
export type Org = { slug: string; name: string; color?: string };
export type Collection = { id: number; project: string; name: string };

/** Canonical project slug: normalizes, follows merges, and creates the project on first use. */
export function resolveProject(db: DB, raw: string | undefined | null): string | undefined {
  if (!raw || !raw.trim()) return undefined;
  let slug = slugify(raw);
  if (!slug) return undefined;
  for (let hops = 0; hops < 10; hops++) {
    const r = db.prepare("SELECT merged_into FROM projects WHERE slug = ?").get(slug) as { merged_into: string | null } | undefined;
    if (!r) {
      db.prepare("INSERT OR IGNORE INTO projects (slug, created_at) VALUES (?, ?)").run(slug, now());
      return slug;
    }
    if (!r.merged_into) return slug;
    slug = r.merged_into;
  }
  return slug;
}

export function resolveCollection(db: DB, project: string | undefined, name: string | undefined | null): number | null {
  if (!project || !name || !name.trim()) return null;
  const n = name.trim().slice(0, 120);
  const r = db.prepare("SELECT id FROM collections WHERE project = ? AND lower(name) = lower(?)").get(project, n) as { id: number } | undefined;
  if (r) return r.id;
  return Number(db.prepare("INSERT INTO collections (project, name, created_at) VALUES (?, ?, ?)").run(project, n, now()).lastInsertRowid);
}

export function categories(db: DB): Category[] {
  return db.prepare("SELECT slug, grp, name, sort FROM categories ORDER BY sort, grp, name").all() as Category[];
}

/** Match a slug, a name, or "Group > Name". Returns undefined when nothing matches. */
export function matchCategory(db: DB, raw: string): string | undefined {
  const all = categories(db);
  const want = raw.trim().toLowerCase();
  const tail = want.includes(">") ? want.split(">").pop()!.trim() : want;
  const s = slugify(raw);
  return (
    all.find((c) => c.slug === want || c.slug === s)?.slug ??
    all.find((c) => c.name.toLowerCase() === tail || `${c.grp} > ${c.name}`.toLowerCase() === want)?.slug
  );
}

/** Primary falls back to 'other' (keeping what the agent asked for as a suggestion); unknown secondaries are dropped into the suggestion too. */
export function resolveCats(db: DB, cat?: string, cats?: string[]): { cat: string | null; cats: string[] | null; suggest: string | null } {
  const suggest: string[] = [];
  let primary: string | null = null;
  if (cat && cat.trim()) {
    primary = matchCategory(db, cat) ?? "other";
    if (primary === "other" && slugify(cat) !== "other") suggest.push(cat.trim());
  }
  const extra: string[] = [];
  for (const c of cats ?? []) {
    const m = matchCategory(db, c);
    if (m && m !== primary && !extra.includes(m)) extra.push(m);
    else if (!m) suggest.push(c.trim());
  }
  return { cat: primary, cats: extra.length ? extra : null, suggest: suggest.length ? suggest.join(", ") : null };
}

export function addCategory(db: DB, grp: string, name: string, sort?: number): Category {
  const slug = slugify(name);
  if (!slug || !grp.trim()) throw new TaxonomyError("group and name are required");
  if (db.prepare("SELECT 1 FROM categories WHERE slug = ?").get(slug)) throw new TaxonomyError(`Category ${slug} already exists`);
  const maxSort = (db.prepare("SELECT COALESCE(MAX(sort), 0) m FROM categories WHERE grp = ? AND slug != 'other'").get(grp.trim()) as { m: number }).m;
  db.prepare("INSERT INTO categories (slug, grp, name, sort, created_at) VALUES (?, ?, ?, ?, ?)").run(slug, grp.trim(), name.trim(), sort ?? (maxSort || 60) + 1, now());
  return { slug, grp: grp.trim(), name: name.trim(), sort: sort ?? maxSort + 1 };
}

export function patchCategory(db: DB, slug: string, p: { grp?: string; name?: string; sort?: number }) {
  if (!db.prepare("SELECT 1 FROM categories WHERE slug = ?").get(slug)) throw new TaxonomyError(`No category ${slug}`);
  db.prepare("UPDATE categories SET grp = COALESCE(?, grp), name = COALESCE(?, name), sort = COALESCE(?, sort) WHERE slug = ?").run(p.grp ?? null, p.name ?? null, p.sort ?? null, slug);
}

/** Remove a category; its decisions move to 'other'. */
export function deleteCategory(db: DB, slug: string) {
  if (slug === "other") throw new TaxonomyError("'other' can't be removed");
  tx(db, () => {
    db.prepare("UPDATE decisions SET cat = 'other' WHERE cat = ?").run(slug);
    db.prepare("UPDATE questions SET cat = 'other' WHERE cat = ?").run(slug);
    db.prepare("DELETE FROM categories WHERE slug = ?").run(slug);
  });
}

export function upsertOrg(db: DB, o: { slug?: string; name: string; color?: string }): Org {
  const slug = slugify(o.slug ?? o.name);
  db.prepare(
    "INSERT INTO orgs (slug, name, color, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(slug) DO UPDATE SET name = excluded.name, color = COALESCE(excluded.color, orgs.color)",
  ).run(slug, o.name, o.color ?? null, now());
  return { slug, name: o.name, color: o.color };
}

export function deleteOrg(db: DB, slug: string) {
  db.prepare("UPDATE projects SET org = NULL WHERE org = ?").run(slug);
  db.prepare("DELETE FROM orgs WHERE slug = ?").run(slug);
}

/** Rename, recolor, move to an org, or merge into another project (moves everything over). */
export function patchProject(db: DB, raw: string, p: { name?: string; color?: string; org?: string | null; merge_into?: string }) {
  const slug = slugify(raw);
  if (!db.prepare("SELECT 1 FROM projects WHERE slug = ?").get(slug)) throw new TaxonomyError(`No project ${slug}`);
  if (p.org) {
    const org = slugify(p.org);
    if (!db.prepare("SELECT 1 FROM orgs WHERE slug = ?").get(org)) throw new TaxonomyError(`No org ${org}`);
    p.org = org;
  }
  tx(db, () => {
    db.prepare("UPDATE projects SET name = COALESCE(?, name), color = COALESCE(?, color) WHERE slug = ?").run(p.name ?? null, p.color ?? null, slug);
    if (p.org !== undefined) db.prepare("UPDATE projects SET org = ? WHERE slug = ?").run(p.org, slug);
    if (p.merge_into) {
      const target = resolveProject(db, p.merge_into)!;
      if (target === slug) throw new TaxonomyError("Can't merge a project into itself");
      for (const t of ["sessions", "decisions", "captures"]) db.prepare(`UPDATE ${t} SET project = ? WHERE project = ?`).run(target, slug);
      // Collections with the same name are folded together.
      for (const c of db.prepare("SELECT id, name FROM collections WHERE project = ?").all(slug) as Collection[]) {
        const to = resolveCollection(db, target, c.name)!;
        db.prepare("UPDATE sessions SET collection_id = ? WHERE collection_id = ?").run(to, c.id);
        db.prepare("UPDATE decisions SET collection_id = ? WHERE collection_id = ?").run(to, c.id);
        db.prepare("DELETE FROM collections WHERE id = ?").run(c.id);
      }
      db.prepare("UPDATE projects SET merged_into = ? WHERE slug = ?").run(target, slug);
      db.prepare("UPDATE projects SET merged_into = ? WHERE merged_into = ?").run(target, slug);
    }
  });
}

export function renameCollection(db: DB, id: number, name: string) {
  const c = db.prepare("SELECT project FROM collections WHERE id = ?").get(id) as { project: string } | undefined;
  if (!c) throw new TaxonomyError(`No collection ${id}`);
  const clash = db.prepare("SELECT id FROM collections WHERE project = ? AND lower(name) = lower(?) AND id != ?").get(c.project, name.trim(), id) as
    | { id: number }
    | undefined;
  tx(db, () => {
    if (clash) {
      db.prepare("UPDATE sessions SET collection_id = ? WHERE collection_id = ?").run(clash.id, id);
      db.prepare("UPDATE decisions SET collection_id = ? WHERE collection_id = ?").run(clash.id, id);
      db.prepare("DELETE FROM collections WHERE id = ?").run(id);
    } else db.prepare("UPDATE collections SET name = ? WHERE id = ?").run(name.trim(), id);
  });
}

export function taxonomy(db: DB) {
  const orgs = db.prepare("SELECT slug, name, color FROM orgs ORDER BY name").all() as Org[];
  const projects = db
    .prepare(
      `SELECT p.slug, p.name, p.color, p.org, p.created_at created,
         (SELECT COUNT(*) FROM decisions d WHERE d.project = p.slug AND d.status = 'active') decisions,
         (SELECT COUNT(*) FROM questions q JOIN sessions s ON s.id = q.session_id WHERE s.project = p.slug AND q.status = 'open') open,
         (SELECT MAX(x) FROM (SELECT MAX(created_at) x FROM decisions WHERE project = p.slug UNION SELECT MAX(updated_at) FROM sessions WHERE project = p.slug)) last
       FROM projects p WHERE p.merged_into IS NULL ORDER BY last DESC, p.slug`,
    )
    .all();
  const cats = db
    .prepare(
      `SELECT c.slug, c.grp, c.name, c.sort,
         (SELECT COUNT(*) FROM decisions d WHERE d.cat = c.slug AND d.status = 'active') decisions
       FROM categories c ORDER BY c.sort, c.grp, c.name`,
    )
    .all();
  const collections = db
    .prepare(
      `SELECT c.id, c.project, c.name,
         (SELECT COUNT(*) FROM decisions d WHERE d.collection_id = c.id AND d.status = 'active') decisions,
         (SELECT COUNT(*) FROM sessions s WHERE s.collection_id = c.id) sessions
       FROM collections c ORDER BY c.project, c.name`,
    )
    .all();
  return { orgs, projects, categories: cats, collections };
}

/** One compact line for agents: the valid category slugs. */
export function categoryLine(db: DB): string {
  return categories(db)
    .map((c) => c.slug)
    .join(" ");
}
