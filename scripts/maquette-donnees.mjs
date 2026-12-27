// Fabrique les données de départ de la maquette (maquette/maquette/donnees.json et les PDF fictifs)
// à partir de la base de démonstration LOCALE. À relancer seulement si le jeu fictif change.
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";
import { nettoyerPieces, reduire } from "./maquette-reduire.mjs";

const url = process.env.DEMO_DB_URL ?? "";
if (process.env.MODE_DEMO !== "oui" || !/@(127\.0\.0\.1|localhost):/.test(url)) throw new Error("Base de démonstration locale attendue.");
const sql = postgres(url, { max: 1 });
const [me] = await sql`select id from public.profiles where email = 'marie.ovangue@ccaimag.test'`;
const [ress] = await sql`select id from public.departments where code = 'RESS'`;
// Seulement ce que ce poste a le droit de voir.
const docs = sql`select id from public.documents where department_id = ${ress.id} and confidentiality_rank <= 2 and status not in ('draft', 'cancelled')`;
const QUERIES = {
  profiles: sql`select id, full_name, email, job_title, is_active, clearance_rank from public.profiles where id = ${me.id}`,
  departments: sql`select id, code, name, is_active from public.departments`,
  department_members: sql`select user_id, department_id, is_primary from public.department_members where user_id = ${me.id}`,
  user_roles: sql`select user_id, role_id, department_id from public.user_roles where user_id = ${me.id}`,
  roles: sql`select id, code, name from public.roles where code = 'gestion_adhesions'`,
  ref_provinces: sql`select * from public.ref_provinces`,
  ref_legal_forms: sql`select * from public.ref_legal_forms`,
  ref_sectors: sql`select * from public.ref_sectors`,
  ref_activities: sql`select * from public.ref_activities`,
  ref_categories: sql`select * from public.ref_categories`,
  ref_membership_fees: sql`select * from public.ref_membership_fees`,
  document_categories: sql`select * from public.document_categories`,
  document_types: sql`select * from public.document_types`,
  confidentiality_levels: sql`select * from public.confidentiality_levels`,
  companies: sql`select * from public.companies order by legal_name`,
  company_contacts: sql`select * from public.company_contacts`,
  company_activities: sql`select * from public.company_activities`,
  company_memberships: sql`select * from public.company_memberships`,
  company_status_history: sql`select * from public.company_status_history`,
  membership_applications: sql`select * from public.membership_applications order by created_at`,
  membership_application_files: sql`select * from public.membership_application_files`,
  documents: sql`select * from public.documents where id in (${docs})`,
  document_versions: sql`select * from public.document_versions where status = 'verified' and document_id in (${docs})`,
};
const tables = {};
for (const [name, query] of Object.entries(QUERIES)) {
  // Passage par le JSON de la base : dates et nombres tels que l'API les rend.
  const [{ rows }] = await sql`select coalesce(json_agg(t), '[]'::json) as rows from (${query}) t`;
  for (const r of rows) {
    delete r.search_text;
    // Auteurs : seul le profil du poste existe dans la maquette.
    for (const k of ["created_by", "updated_by", "decided_by", "registered_by"]) if (r[k]) r[k] = me.id;
  }
  tables[name] = rows;
}
Object.assign(tables, reduire(tables));
const counters = Object.fromEntries((await sql`select series_code, year, last_value from private.numbering_counters where series_code in ('ADH', 'CONS', 'DOC')`).map((c) => [`${c.series_code}-${c.year}`, Number(c.last_value)]));
await sql.end();

const dir = "maquette/public/pieces";
mkdirSync(dir, { recursive: true });
for (const f of readdirSync(dir)) rmSync(`${dir}/${f}`);
const storage = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY).storage.from("documents");
for (const v of tables.document_versions) {
  const { data, error } = await storage.download(v.storage_path);
  if (error) throw error;
  writeFileSync(`${dir}/${v.id}.pdf`, Buffer.from(await data.arrayBuffer()));
}
nettoyerPieces(tables, dir);
const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Libreville" }).format(new Date());
writeFileSync("maquette/maquette/donnees.json", `${JSON.stringify({ day, userId: me.id, departmentId: ress.id, counters, tables })}\n`);
console.log(Object.entries(tables).map(([k, v]) => `${k} ${v.length}`).join(", "));
