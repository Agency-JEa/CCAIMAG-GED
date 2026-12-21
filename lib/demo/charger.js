// Chargement (et remise à zéro) des données fictives de la démonstration.
//
// Chaque dossier passe par les vraies règles de la plateforme : brouillon déposé avec la session
// de l'agent (la RLS s'applique), fichier contrôlé par la fonction de la base, circuit démarré
// par la base, puis chaque étape jouée par l'agent qui en a le droit (workflow_perform). Seules
// les dates sont ensuite reculées, pour que la démonstration ait un historique crédible.
//
// À n'utiliser que sur une base de démonstration : tout le contenu métier est effacé.
// Le journal d'audit n'est jamais effacé (table en ajout seul) : il garde aussi les remises à zéro.

import { createHash, randomBytes } from "node:crypto";
import { buildPdf, pdfPlainText } from "./pdf.js";
import { CERTIFICATS, COURRIERS_ENTRANTS, COURRIERS_SORTANTS, DOCUMENTS, ENTREPRISES } from "./jeu.js";

const DAY = 86_400_000;
const CHAMBRE = "Chambre de Commerce, d'Agriculture, d'Industrie, des Mines et de l'Artisanat du Gabon";

export const DEPARTEMENTS = [
  ["DG", "Direction générale"],
  ["COUR", "Bureau du courrier"],
  ["RESS", "Ressortissants et fichier consulaire"],
  ["FORM", "Formalités et services aux entreprises"],
  ["APPUI", "Appui et promotion économique"],
  ["INFO", "Information économique"],
  ["PART", "Partenariats et coopération"],
  ["RH", "Ressources humaines"],
  ["FIN", "Finances et comptabilité"],
  ["MGSI", "Moyens généraux et système d'information"],
];

// Comptes de démonstration (mêmes profils que supabase/seed.sql).
export const COMPTES = {
  admin: { email: "admin@ccaimag.test", nom: "Aimé Nzé", poste: "Administrateur système", dep: "MGSI", role: "admin_technique", rang: 1 },
  dg: { email: "dg@ccaimag.test", nom: "Brigitte Ondo", poste: "Directrice générale", dep: "DG", role: "direction_generale", rang: 4 },
  chef: { email: "chef.formalites@ccaimag.test", nom: "Christian Mba", poste: "Chef du service Formalités", dep: "FORM", role: "chef_service", rang: 3 },
  courrier: { email: "courrier@ccaimag.test", nom: "Diane Moussavou", poste: "Agent du courrier", dep: "COUR", role: "agent_courrier", rang: 2 },
  agent: { email: "agent.formalites@ccaimag.test", nom: "Éric Nguema", poste: "Agent Formalités", dep: "FORM", role: "agent_service", rang: 2 },
  referent: { email: "referent@ccaimag.test", nom: "Fanny Obame", poste: "Référente documentaire", dep: "MGSI", role: "referent_documentaire", rang: 2 },
  consulaire: { email: "consulaire@ccaimag.test", nom: "Hervé Mintsa", poste: "Agent du fichier consulaire", dep: "RESS", role: "agent_consulaire", rang: 2 },
  respConsulaire: { email: "resp.consulaire@ccaimag.test", nom: "Irène Koumba", poste: "Responsable du fichier consulaire", dep: "RESS", role: "responsable_consulaire", rang: 2 },
  inactif: { email: "inactif@ccaimag.test", nom: "Gaston Ella", poste: "Ancien agent", dep: "FORM", role: "agent_service", rang: 2, inactif: true },
};

// Générateur pseudo-aléatoire déterministe : le même jeu à chaque chargement.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function isoDate(d) {
  return new Date(d.getTime() + 3_600_000).toISOString().slice(0, 10); // heure de Libreville
}

function frDate(d) {
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Libreville" }).format(d);
}

/** Dates d'un dossier : enregistrement il y a `j` jours (heures ouvrées), puis une date par
 *  action, espacées sans jamais dépasser l'heure actuelle. */
export function storyDates(now, j, steps, rand = Math.random) {
  const start = new Date(now.getTime() - j * DAY);
  start.setUTCHours(7 + Math.floor(rand() * 6), Math.floor(rand() * 60), 0, 0); // 8 h à 13 h à Libreville
  if (start > now) start.setTime(now.getTime() - 3 * 3_600_000);
  const room = Math.max(now.getTime() - start.getTime() - 3_600_000, 60_000);
  const gap = Math.min(DAY * 1.2, room / (steps + 1));
  const dates = [start];
  for (let i = 1; i <= steps; i++) dates.push(new Date(start.getTime() + gap * i * (0.8 + rand() * 0.3)));
  return dates;
}

function categoryFor(text) {
  const t = text.toLowerCase();
  if (t.includes("certificat d'origine") || t.includes("export")) return "310";
  if (t.includes("attestation") || t.includes("certificat")) return "320";
  if (t.includes("fichier consulaire") || t.includes("inscription") || t.includes("radiation") || t.includes("adresse")) return "220";
  if (t.includes("formation") || t.includes("agrément")) return "410";
  if (t.includes("mission") || t.includes("foire") || t.includes("forum") || t.includes("assemblée")) return "430";
  if (t.includes("partenariat")) return "610";
  if (t.includes("budg")) return "810";
  return "130";
}

// --- Accès à la base, au nom d'un agent ---------------------------------------------------------

async function asUser(tx, uid) {
  await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: uid, role: "authenticated" })}, true)`;
  await tx.unsafe("set local role authenticated");
}

async function asService(tx) {
  await tx`select set_config('request.jwt.claims', ${JSON.stringify({ role: "service_role" })}, true)`;
  await tx.unsafe("set local role service_role");
}

async function asOwner(tx) {
  await tx.unsafe("reset role");
  await tx`select set_config('request.jwt.claims', '', true)`;
}

// --- Effacement ---------------------------------------------------------------------------------

async function removeFiles(sql, storage, log) {
  const docs = await sql`select storage_path from public.document_versions`;
  const imports = await sql`select file_path from public.company_import_batches where file_path is not null`;
  for (const [bucket, paths] of [["documents", docs.map((r) => r.storage_path)], ["imports-consulaires", imports.map((r) => r.file_path)]]) {
    for (let i = 0; i < paths.length; i += 500) {
      const { error } = await storage.from(bucket).remove(paths.slice(i, i + 500));
      if (error) log(`Fichiers non retirés (${bucket}) : ${error.message}`);
    }
  }
}

async function wipe(sql) {
  await sql.unsafe(`
    truncate public.documents, public.notifications, public.companies, public.company_import_batches cascade;
    delete from private.numbering_counters where series_code in ('DOC', 'CE', 'CS', 'CO', 'CONS');
  `);
}

// --- Comptes ------------------------------------------------------------------------------------

async function ensureAccounts(sql, admin, { randomPasswords, log }) {
  for (const [code, name] of DEPARTEMENTS) {
    await sql`insert into public.departments (code, name, description) values (${code}, ${name}, 'Provisoire')
              on conflict (code) do update set name = excluded.name, is_active = true`;
  }
  const ids = {};
  for (const [key, c] of Object.entries(COMPTES)) {
    let [row] = await sql`select id from public.profiles where lower(email) = ${c.email}`;
    if (!row) {
      const { data, error } = await admin.auth.admin.createUser({
        email: c.email,
        email_confirm: true,
        password: randomBytes(24).toString("base64url"),
        user_metadata: { full_name: c.nom },
      });
      if (error) throw new Error(`Compte ${c.email} : ${error.message}`);
      row = { id: data.user.id };
      log(`Compte créé : ${c.email}`);
    } else if (randomPasswords) {
      await admin.auth.admin.updateUserById(row.id, { password: randomBytes(24).toString("base64url") });
    }
    ids[key] = row.id;

    // Double authentification retirée : la connexion en un clic doit rester possible.
    const { data: factors } = await admin.auth.admin.mfa.listFactors({ userId: row.id });
    for (const f of factors?.factors ?? []) await admin.auth.admin.mfa.deleteFactor({ id: f.id, userId: row.id });

    await sql`update public.profiles set full_name = ${c.nom}, job_title = ${c.poste}, clearance_rank = ${c.rang},
              is_active = ${!c.inactif} where id = ${row.id}`;
    await sql`delete from public.department_members where user_id = ${row.id}`;
    await sql`insert into public.department_members (user_id, department_id, is_primary)
              select ${row.id}, d.id, true from public.departments d where d.code = ${c.dep}`;
    await sql`delete from public.user_roles where user_id = ${row.id}`;
    await sql`insert into public.user_roles (user_id, role_id, department_id)
              select ${row.id}, r.id, case when r.code in ('chef_service', 'agent_service')
                then (select d.id from public.departments d where d.code = ${c.dep}) end
              from public.roles r where r.code = ${c.role}`;
  }
  await sql`update public.departments set head_user_id = null`;
  await sql`update public.departments set head_user_id = ${ids.dg} where code = 'DG'`;
  await sql`update public.departments set head_user_id = ${ids.chef} where code = 'FORM'`;

  // Comptes ajoutés pendant une présentation : retirés.
  const extra = await sql`select id from public.profiles where id <> all(${Object.values(ids)})`;
  for (const { id } of extra) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) log(`Compte ${id} non supprimé : ${error.message}`);
  }
  return ids;
}

// --- Entreprises --------------------------------------------------------------------------------

async function loadCompanies(sql, now) {
  const rand = rng(2026);
  const year = Number(isoDate(now).slice(0, 4));
  const ids = [];
  for (const [i, e] of ENTREPRISES.entries()) {
    const [name, trade, form, sector, activity, city, province, founded, rep, status] = e;
    const slug = (trade ?? name).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "").slice(0, 14);
    const registered = Math.min(founded + (i % 2), year);
    const phone = `+241 0${1 + (i % 7)} ${String(10 + ((i * 37) % 89)).padStart(2, "0")} ${String(10 + ((i * 53) % 89)).padStart(2, "0")} ${String(10 + ((i * 71) % 89)).padStart(2, "0")}`;
    const [row] = await sql`
      insert into public.companies (consular_number, legal_name, trade_name, legal_form_code, sector_code, founded_on,
        registered_on, tax_id, address, city, province_code, phone, email, legal_representative, manager_name, notes)
      values (${`CONS-${registered}-${String(1200 + i * 7).padStart(6, "0")}`}, ${name}, ${trade}, ${form}, ${sector},
        ${`${founded}-${String(1 + (i % 12)).padStart(2, "0")}-${String(1 + ((i * 3) % 27)).padStart(2, "0")}`},
        ${`${registered}-${String(1 + ((i + 4) % 12)).padStart(2, "0")}-15`},
        ${form === "EI" ? null : `NIF-${String(700000 + i * 1371).slice(0, 6)}-${String.fromCharCode(65 + (i % 26))}`},
        ${`BP ${1000 + i * 23}, quartier ${["Centre", "Louis", "Glass", "Akébé", "Oloumi", "Nombakélé", "Batterie IV"][i % 7]}`},
        ${city}, ${province}, ${phone}, ${`contact@${slug}.ga.demo`}, ${rep},
        ${i % 3 === 0 ? rep : null}, ${i % 5 === 0 ? "Entreprise suivie pour l'accompagnement à l'export." : null})
      returning id`;
    ids.push(row.id);
    await sql`insert into public.company_activities (company_id, activity_code, is_main) values (${row.id}, ${activity}, true)`;
    if (sector === "IND" || sector === "AGR") {
      await sql`insert into public.company_activities (company_id, activity_code, is_main) values (${row.id}, 'COM_IMP', false)`;
    }
    await sql`insert into public.company_contacts (company_id, full_name, role, phone, email, is_primary)
              values (${row.id}, ${rep}, ${form === "EI" ? "Exploitant" : "Représentant légal"}, ${phone}, ${`direction@${slug}.ga.demo`}, true)`;
    if (i % 4 === 1) {
      await sql`insert into public.company_contacts (company_id, full_name, role, phone, is_primary)
                values (${row.id}, ${["Aurélie Nkoghe", "Didier Moussavou", "Prisca Mboumba", "Arnaud Essone"][i % 4]}, 'Responsable administratif', ${phone.replace(/..$/, "42")}, false)`;
    }
    // Cotisations : année passée réglée, année en cours réglée pour deux tiers des entreprises.
    if (registered < year) {
      await sql`insert into public.company_memberships (company_id, year, status, amount, paid_on, receipt_reference)
                values (${row.id}, ${year - 1}, 'paid', ${[50000, 100000, 250000][i % 3]}, ${`${year - 1}-03-${String(5 + (i % 20)).padStart(2, "0")}`}, ${`REC-${year - 1}-${String(300 + i).padStart(4, "0")}`})`;
    }
    const paid = status === "active" && rand() < 0.67;
    await sql`insert into public.company_memberships (company_id, year, status, amount, paid_on, receipt_reference)
              values (${row.id}, ${year}, ${paid ? "paid" : "due"}, ${[50000, 100000, 250000][i % 3]},
                      ${paid ? `${year}-02-${String(3 + (i % 24)).padStart(2, "0")}` : null}, ${paid ? `REC-${year}-${String(100 + i).padStart(4, "0")}` : null})`;
  }
  // Statuts particuliers, avec leur motif.
  for (const [i, e] of ENTREPRISES.entries()) {
    const status = e[9];
    if (status === "active") continue;
    await sql.begin(async (tx) => {
      const reason = status === "struck_off" ? "Cessation d'activité déclarée par l'exploitant." : "Cotisations impayées depuis deux exercices, relances sans réponse.";
      await tx`select set_config('ccaimag.status_reason', ${reason}, true)`;
      await tx`update public.companies set status = ${status} where id = ${ids[i]}`;
    });
  }
  return ids;
}

// --- Dossiers -----------------------------------------------------------------------------------

async function refs(sql) {
  const types = Object.fromEntries((await sql`select id, code from public.document_types`).map((r) => [r.code, r.id]));
  const cats = Object.fromEntries((await sql`select id, code from public.document_categories`).map((r) => [r.code, r.id]));
  const deps = Object.fromEntries((await sql`select id, code from public.departments`).map((r) => [r.code, r.id]));
  return { types, cats, deps };
}

/** Dépose un document (brouillon + fichier contrôlé) au nom de l'agent, comme l'interface. */
async function deposit(tx, storage, { uid, cat, meta, mail, pdf, filename }) {
  await asUser(tx, uid);
  const [doc] = await tx`insert into public.documents ${tx(meta)} returning id`;
  if (mail) await tx`insert into public.${tx(mail.table)} ${tx({ document_id: doc.id, ...mail.row })}`;
  const year = new Date().getUTCFullYear();
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  const tag = Array.from(randomBytes(12), (b) => alphabet[b % alphabet.length]).join("");
  const path = `${year}/${cat}/${doc.id}/v-${tag}.pdf`;
  const [version] = await tx`insert into public.document_versions (document_id, storage_path, original_filename)
                             values (${doc.id}, ${path}, ${filename}) returning id`;
  const bytes = buildPdf(pdf);
  const { error } = await storage.from("documents").upload(path, bytes, { contentType: "application/pdf", upsert: true });
  if (error) throw new Error(`Envoi du fichier ${filename} : ${error.message}`);
  await asService(tx);
  const sha = createHash("sha256").update(bytes).digest("hex");
  await tx`select public.verify_document_version(${version.id}, ${sha}, 'application/pdf')`;
  await asOwner(tx);
  // Texte du fichier, comme l'aurait lu le service d'extraction.
  await tx`update public.document_texts set status = 'done', method = 'pdftotext', content = ${pdfPlainText(pdf)}, pages = 1
           where version_id = ${version.id}`;
  return doc.id;
}

async function act(tx, uid, documentId, action, { comment = null, payload = {} } = {}) {
  await asOwner(tx);
  const [task] = await tx`select t.id from public.workflow_tasks t join public.workflow_instances i on i.id = t.instance_id
                          where i.document_id = ${documentId} and t.status = 'open' limit 1`;
  if (!task) throw new Error(`Aucune tâche ouverte pour l'action ${action}.`);
  await asUser(tx, uid);
  await tx`select public.workflow_perform(${task.id}, ${action}, ${comment}, ${tx.json(payload)})`;
  await asOwner(tx);
}

/** Recule les dates d'un dossier : dates[0] = enregistrement, puis une date par action. */
async function backdate(tx, documentId, dates, { read, now = new Date(), late = false }) {
  await asOwner(tx);
  const start = dates[0];
  const last = dates.at(-1);
  const instances = await tx`select id, status from public.workflow_instances where document_id = ${documentId}`;
  await tx`update public.documents set created_at = ${new Date(start - 600_000)}, registered_at = ${start}, updated_at = ${last}
           where id = ${documentId}`;
  await tx`update public.document_versions set created_at = ${new Date(start - 300_000)}, verified_at = ${start} where document_id = ${documentId}`;
  await tx`update public.document_texts set created_at = ${start}, updated_at = ${start} where document_id = ${documentId}`;
  for (const t of ["mail_incoming", "mail_outgoing", "origin_certificate_requests"]) {
    await tx`update public.${tx(t)} set created_at = ${new Date(start - 600_000)} where document_id = ${documentId}`;
  }
  for (const inst of instances) {
    const actions = await tx`select id, task_id, action from public.workflow_actions where instance_id = ${inst.id} order by id`;
    // Action de démarrage = enregistrement ; les suivantes prennent les dates suivantes.
    let k = 0;
    const when = new Map();
    for (const a of actions) {
      const d = a.action === "start" ? start : dates[Math.min(++k, dates.length - 1)];
      when.set(a.id, d);
      await tx`update public.workflow_actions set created_at = ${d} where id = ${a.id}`;
    }
    const tasks = await tx`select t.id, t.status, s.sla_days, s.code as step from public.workflow_tasks t
                           join public.workflow_steps s on s.id = t.step_id where t.instance_id = ${inst.id}`;
    const doneAt = (taskId) => {
      const own = actions.filter((a) => a.task_id === taskId && !["take", "release", "comment", "instruct"].includes(a.action));
      return own.length ? when.get(own.at(-1).id) : null;
    };
    const ordered = tasks.map((t) => ({ ...t, done: doneAt(t.id) })).sort((a, b) => (a.done ?? Infinity) - (b.done ?? Infinity));
    let created = start;
    for (const t of ordered) {
      let due = t.sla_days ? new Date(created.getTime() + t.sla_days * DAY) : null;
      // Tâche en cours : en retard seulement pour les dossiers choisis, sinon échéance à venir.
      if (due && !t.done && !late && due < now) due = new Date(now.getTime() + DAY * (1 + (created.getUTCDate() % 3)));
      await tx`update public.workflow_tasks set created_at = ${created}, due_at = ${due}::timestamptz,
               taken_at = case when taken_at is not null then ${t.done ?? created}::timestamptz end,
               completed_at = case when completed_at is not null then ${t.done}::timestamptz end,
               due_soon_notified_at = null, overdue_notified_at = null
               where id = ${t.id}`;
      if (t.step === "signature" && t.done) {
        await tx`update public.mail_outgoing set signed_at = ${t.done} where document_id = ${documentId} and signed_at is not null`;
        await tx`update public.origin_certificate_requests set signed_at = ${t.done}, issued_on = ${isoDate(t.done)}
                 where document_id = ${documentId} and signed_at is not null`;
      }
      if (t.done) created = t.done;
    }
    await tx`update public.workflow_instances set started_at = ${start},
             completed_at = case when status <> 'running' then ${last}::timestamptz end where id = ${inst.id}`;
  }
  await tx`update public.notifications set created_at = ${last}, read_at = ${new Date(last.getTime() + 3_600_000)}
           where document_id = ${documentId}`;
  if (!read) {
    // Reste non lue, pour chaque agent qui peut prendre l'étape en cours, sa dernière notification.
    await tx`update public.notifications set read_at = null
             where id in (select distinct on (n.user_id) n.id from public.notifications n
                          join public.workflow_instances i on i.document_id = n.document_id
                          join public.workflow_tasks t on t.instance_id = i.id and t.status = 'open'
                          where n.document_id = ${documentId} and private.user_can_hold_task(n.user_id, t.id)
                          order by n.user_id, (n.kind = 'task') desc, n.ctid desc)`;
  }
}

function letter({ from, to, ref, date, objet, corps, signature }) {
  return {
    title: objet,
    blocks: [
      { text: `${from}`, bold: true, size: 10, gap: 6 },
      { text: `À l'attention de : ${to}`, size: 10 },
      { text: `Libreville, le ${frDate(date)}${ref ? `     Réf. : ${ref}` : ""}`, size: 10, gap: 8 },
      { text: `Objet : ${objet}`, bold: true, gap: 14 },
      { text: "Madame, Monsieur,", gap: 14 },
      { text: corps, gap: 8 },
      { text: "Nous vous prions d'agréer, Madame, Monsieur, l'expression de notre considération distinguée.", gap: 8 },
      { text: signature, bold: true, gap: 22 },
    ],
    footer: "Document fictif créé pour la démonstration de la plateforme de gestion électronique des documents.",
  };
}

const INCOMING_BODY = {
  "310": "Dans le cadre de nos opérations d'exportation, nous sollicitons l'appui de vos services pour l'accomplissement des formalités nécessaires. Vous trouverez ci-joint les pièces justificatives correspondantes.",
  "320": "Nous avons l'honneur de solliciter la délivrance du document visé en objet, nécessaire au dépôt de notre dossier. Notre entreprise est à jour de ses cotisations consulaires.",
  "220": "Nous vous saurions gré de bien vouloir procéder à la mise à jour de notre dossier au fichier consulaire, conformément aux informations jointes à la présente.",
  "410": "Nous souhaiterions obtenir des informations sur les conditions et le calendrier des formations proposées par la Chambre au cours des prochains mois.",
  "430": "Nous avons le plaisir de porter à votre connaissance l'organisation de cet événement et souhaiterions vivement la participation d'une délégation de la Chambre.",
  "610": "Nous souhaitons vous présenter une proposition de collaboration susceptible d'intéresser la Chambre et ses ressortissants.",
  "810": "Nous vous transmettons, pour information et suite à donner, les éléments relatifs au calendrier de préparation budgétaire.",
  "130": "Nous avons l'honneur de porter à votre attention la demande visée en objet et restons à votre disposition pour tout renseignement complémentaire.",
};

async function loadIncoming(sql, storage, ctx, m) {
  const { u, r, companies, now, rand } = ctx;
  {
    const steps = { direction: 0, service: 1, traitement: 2, visa: 3, termine: 4, classe: 1 }[m.etape];
    const dates = storyDates(now, m.j, steps, rand);
    const received = new Date(dates[0].getTime() - (m.j > 2 ? DAY : 0));
    const cat = categoryFor(m.objet);
    await sql.begin(async (tx) => {
      const docId = await deposit(tx, storage, {
        uid: u.courrier,
        cat,
        filename: `courrier-${m.expediteur.toLowerCase().normalize("NFD").replace(/[^a-z]+/g, "-").slice(0, 30)}.pdf`,
        meta: {
          title: m.objet, type_id: r.types.courrier, category_id: r.cats[cat], department_id: r.deps.COUR, confidentiality_rank: 1,
          document_date: isoDate(new Date(received.getTime() - 2 * DAY)), sender_label: m.expediteur, recipient_label: CHAMBRE,
          company_id: m.e == null ? null : companies[m.e],
        },
        mail: {
          table: "mail_incoming",
          row: {
            sender_name: m.expediteur, sender_reference: m.ref, sender_company_id: m.e == null ? null : companies[m.e],
            received_on: isoDate(received), channel: m.e == null ? "post" : ["hand", "email", "post"][m.j % 3],
            priority: m.priorite ?? "normal",
            response_due_on: m.reponse != null ? isoDate(new Date(now.getTime() + m.reponse * DAY)) : (m.j % 2 ? isoDate(new Date(received.getTime() + 15 * DAY)) : null),
          },
        },
        pdf: letter({
          from: m.expediteur, to: "Madame la Directrice générale de la Chambre de Commerce", ref: m.ref, date: received,
          objet: m.objet, corps: INCOMING_BODY[cat], signature: m.e == null ? "Le Secrétariat" : ENTREPRISES[m.e][8],
        }),
      });
      if (m.etape === "classe") {
        await act(tx, u.dg, docId, "close", { comment: "Sans suite : sollicitation commerciale." });
      } else if (steps >= 1) {
        await act(tx, u.dg, docId, "assign_department", { payload: { department_id: r.deps.FORM }, comment: m.priorite === "urgent" ? "Urgent. Me rendre compte." : "Pour traitement." });
        if (steps >= 2) await act(tx, u.chef, docId, "assign_user", { payload: { user_id: u.agent }, comment: "Merci de préparer la réponse." });
        if (steps >= 3) await act(tx, u.agent, docId, "submit", { comment: "Projet de réponse préparé, pièces vérifiées." });
        if (steps >= 4) await act(tx, u.chef, docId, "approve", { comment: "Vu, conforme." });
      }
      await backdate(tx, docId, dates, { read: ["termine", "classe"].includes(m.etape), now, late: m.j >= 9 });
      return docId;
    });
  }
}

async function loadOutgoing(sql, storage, ctx, m) {
  const { u, r, companies, now, rand } = ctx;
  {
    const steps = { redaction: 0, visa: 1, signature: 2, envoi: 3, envoye: 4, refuse: 3 }[m.etape];
    const dates = storyDates(now, m.j, steps, rand);
    const cat = categoryFor(m.objet);
    await sql.begin(async (tx) => {
      const docId = await deposit(tx, storage, {
        uid: u.agent,
        cat,
        filename: `reponse-${(m.destinataire).toLowerCase().normalize("NFD").replace(/[^a-z]+/g, "-").slice(0, 30)}.pdf`,
        meta: {
          title: m.objet, type_id: r.types.courrier, category_id: r.cats[cat], department_id: r.deps.FORM, confidentiality_rank: 1,
          document_date: isoDate(dates[0]), sender_label: CHAMBRE, recipient_label: m.destinataire,
          company_id: m.e == null ? null : companies[m.e],
        },
        mail: {
          table: "mail_outgoing",
          row: {
            recipient_name: m.destinataire, recipient_company_id: m.e == null ? null : companies[m.e],
            recipient_address: m.e == null ? "Libreville" : `${ENTREPRISES[m.e][5]}, Gabon`,
            recipient_email: m.e == null ? null : `direction@${(ENTREPRISES[m.e][1] ?? ENTREPRISES[m.e][0]).toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "").slice(0, 14)}.ga.demo`,
          },
        },
        pdf: letter({
          from: CHAMBRE, to: m.destinataire, ref: null, date: dates[0], objet: m.objet,
          corps: "Faisant suite à votre correspondance, nous avons l'honneur de vous faire connaître la suite réservée à votre demande. Nos services restent à votre disposition pour tout complément d'information.",
          signature: "La Directrice générale, Brigitte Ondo",
        }),
      });
      if (steps >= 1) await act(tx, u.agent, docId, "submit", { comment: "Projet soumis au visa." });
      if (steps >= 2) await act(tx, u.chef, docId, "approve", { comment: "Vu." });
      if (m.etape === "refuse") {
        await act(tx, u.dg, docId, "reject", { comment: "La Chambre ne donne pas suite à ce type de partenariat." });
      } else {
        if (steps >= 3) await act(tx, u.dg, docId, "approve", { comment: "Signé." });
        if (steps >= 4) await act(tx, u.courrier, docId, "record_sending", { payload: { sent_on: isoDate(dates[4]), channel: m.j % 2 ? "email" : "post" } });
      }
      await backdate(tx, docId, dates, { read: ["envoye", "refuse"].includes(m.etape), now, late: m.j >= 9 });
      return docId;
    });
  }
}

async function loadCertificate(sql, storage, ctx, c) {
  const { u, r, companies, now, rand } = ctx;
  {
    const steps = { instruction: 0, visa: 1, signature: 2, remise: 3, remis: 4, refuse: 2 }[c.etape];
    const dates = storyDates(now, c.j, steps, rand);
    const e = ENTREPRISES[c.e];
    const companyId = companies[c.e];
    const invoiceRef = `FAC-${isoDate(dates[0]).slice(0, 4)}-${String(400 + c.j * 3).padStart(4, "0")}`;
    await sql.begin(async (tx) => {
      // Pièce : la facture commerciale de l'exportateur.
      const pieceId = await deposit(tx, storage, {
        uid: u.agent,
        cat: "310",
        filename: `facture-${invoiceRef.toLowerCase()}.pdf`,
        meta: {
          title: `Facture commerciale ${invoiceRef}, ${e[0]}`, type_id: r.types.piece_justificative, category_id: r.cats["310"], department_id: r.deps.FORM,
          confidentiality_rank: 1, document_date: isoDate(new Date(dates[0].getTime() - 2 * DAY)), sender_label: e[0], company_id: companyId,
        },
        pdf: {
          title: `Facture commerciale ${invoiceRef}`,
          blocks: [
            { text: `Vendeur : ${e[0]}, ${e[5]}, Gabon`, bold: true, gap: 6 },
            { text: `Acheteur : Société importatrice, ${c.destination}` },
            { text: `Marchandise : ${c.produit} (code SH ${c.sh})`, gap: 10 },
            { text: `Quantité : ${c.qte} ${c.unite}     Poids brut : ${Number(c.poids).toLocaleString("fr-FR")} kg` },
            { text: `Montant total : ${(Number(c.qte) * 185000).toLocaleString("fr-FR")} FCFA, conditions FOB Owendo.`, gap: 10 },
          ],
          footer: "Document fictif créé pour la démonstration.",
        },
      });
      const docId = await deposit(tx, storage, {
        uid: u.agent,
        cat: "310",
        filename: `demande-certificat-${c.e}-${c.j}.pdf`,
        meta: {
          title: `Certificat d'origine, ${c.produit.toLowerCase()} vers ${c.destination}`, type_id: r.types.demande_certificat_origine,
          category_id: r.cats["310"], department_id: r.deps.FORM, confidentiality_rank: 1, company_id: companyId,
          document_date: isoDate(dates[0]),
        },
        mail: {
          table: "origin_certificate_requests",
          row: {
            company_id: companyId, exporter_name: e[0], exporter_address: `${e[5]}, Gabon`,
            consignee_name: `Importateur ${["Atlantique", "Horizon", "Équateur", "Sahel", "Delta"][c.j % 5]} SA`,
            consignee_address: c.destination, origin_country: "Gabon", destination_country: c.destination,
            transport_mode: c.transport, transport_details: c.transport === "sea" ? "Port d'Owendo" : null,
            invoice_reference: invoiceRef, invoice_date: isoDate(new Date(dates[0].getTime() - 2 * DAY)),
            goods: tx.json([{ description: c.produit, hs_code: c.sh, quantity: c.qte, unit: c.unite, gross_weight: c.poids, marks: `${e[1] ?? "EXP"}/${c.j}` }]),
          },
        },
        pdf: {
          title: "Demande de certificat d'origine",
          blocks: [
            { text: `Exportateur : ${e[0]}, ${e[5]}, Gabon`, bold: true, gap: 6 },
            { text: `Pays d'origine : Gabon     Pays de destination : ${c.destination}` },
            { text: `Marchandises : ${c.produit}, code SH ${c.sh}, ${c.qte} ${c.unite}, poids brut ${Number(c.poids).toLocaleString("fr-FR")} kg`, gap: 10 },
            { text: `Facture commerciale : ${invoiceRef}` },
            { text: "L'exportateur déclare que les marchandises désignées ci-dessus sont originaires du Gabon et sollicite la délivrance d'un certificat d'origine.", gap: 12 },
            { text: e[8], bold: true, gap: 18 },
          ],
          footer: "Document fictif créé pour la démonstration.",
        },
      });
      await asUser(tx, u.agent);
      await tx`insert into public.origin_certificate_attachments (document_id, request_document_id, kind) values (${pieceId}, ${docId}, 'facture')`;
      await asOwner(tx);
      if (steps >= 1) await act(tx, u.agent, docId, "submit", { comment: "Dossier complet : facture et justificatif d'origine vérifiés." });
      if (c.etape === "refuse") {
        await act(tx, u.chef, docId, "reject", { comment: "Origine non justifiée : attestation de provenance absente du dossier." });
      } else {
        if (steps >= 2) await act(tx, u.chef, docId, "approve", { comment: "Vu, conforme." });
        if (steps >= 3) await act(tx, u.dg, docId, "approve", { comment: "Signé." });
        // Remise enregistrée le jour même (la base refuse une remise avant la délivrance), puis datée.
        if (steps >= 4) await act(tx, u.agent, docId, "record_delivery", { payload: { delivered_on: isoDate(now), delivered_to: e[8] } });
      }
      await backdate(tx, docId, dates, { read: ["remis", "refuse"].includes(c.etape), now, late: c.j >= 9 });
      if (steps >= 4 && c.etape === "remis") {
        await tx`update public.origin_certificate_requests set delivered_on = ${isoDate(dates[4])} where document_id = ${docId}`;
      }
      await backdate(tx, pieceId, [new Date(dates[0].getTime() - 1_800_000)], { read: true });
    });
  }
}

async function loadDocument(sql, storage, ctx, d) {
  const { u, r, companies, now, rand } = ctx;
  {
    const dates = storyDates(now, d.j, 0, rand);
    const uid = { dg: u.dg, chef: u.chef, agent: u.agent }[d.par];
    const id = await sql.begin(async (tx) => {
      const docId = await deposit(tx, storage, {
        uid,
        cat: d.cat,
        filename: `${d.type}-${d.j}.pdf`,
        meta: {
          title: d.titre, type_id: r.types[d.type], category_id: r.cats[d.cat], department_id: r.deps[d.dep],
          confidentiality_rank: d.rang, document_date: isoDate(new Date(dates[0].getTime() - DAY)),
          sender_label: d.expediteur ?? null, company_id: d.e == null ? null : companies[d.e],
          keywords: d.type === "rapport" ? ["étude", "export"] : null,
        },
        pdf: {
          title: d.titre,
          blocks: [
            { text: `Date : ${frDate(dates[0])}`, size: 10, gap: 6 },
            { text: d.corps, gap: 12 },
            { text: d.rang >= 3 ? "Diffusion restreinte : document confidentiel." : "Diffusion interne.", size: 9, gap: 14, color: "0.4 0.42 0.41" },
          ],
          footer: "Document fictif créé pour la démonstration.",
        },
      });
      await backdate(tx, docId, dates, { read: true });
      return docId;
    });
    if (d.archive) ctx.toArchive.push({ id, lieu: d.archive, date: new Date(dates[0].getTime() + 20 * DAY) });
  }
}

// Versement aux archives par la référente documentaire.
async function archive(sql, { u, now, toArchive }) {
  for (const a of toArchive) {
    await sql.begin(async (tx) => {
      await asUser(tx, u.referent);
      await tx`select public.archive_documents(${[a.id]}::uuid[], ${a.lieu})`;
      await asOwner(tx);
      const when = a.date > now ? new Date(now.getTime() - DAY) : a.date;
      await tx`update public.archive_records set archived_at = ${when}, updated_at = ${when} where document_id = ${a.id}`;
      await tx`update public.archive_events set created_at = ${when} where document_id = ${a.id}`;
    });
  }
}

/**
 * Efface le contenu métier et recharge le jeu fictif.
 * sql : client postgres connecté avec le rôle propriétaire (postgres) de la base de démonstration.
 * admin : client Supabase avec la clé secrète (stockage et comptes).
 */
export async function loadDemo({ sql, admin, now = new Date(), randomPasswords = false, log = () => {} }) {
  const started = Date.now();
  await removeFiles(sql, admin.storage, log);
  await wipe(sql);
  log("Données effacées.");
  const u = await ensureAccounts(sql, admin, { randomPasswords, log });
  const companies = await loadCompanies(sql, now);
  log(`${companies.length} entreprises.`);
  const ctx = { u, r: await refs(sql), companies, now, rand: rng(1960), toArchive: [] };
  // Tous les dossiers dans l'ordre de leur date : les numéros d'enregistrement se suivent.
  const jobs = [
    ...COURRIERS_ENTRANTS.map((m) => ({ j: m.j, run: () => loadIncoming(sql, admin.storage, ctx, m) })),
    ...COURRIERS_SORTANTS.map((m) => ({ j: m.j, run: () => loadOutgoing(sql, admin.storage, ctx, m) })),
    ...CERTIFICATS.map((c) => ({ j: c.j + 0.5, run: () => loadCertificate(sql, admin.storage, ctx, c) })),
    ...DOCUMENTS.map((d) => ({ j: d.j, run: () => loadDocument(sql, admin.storage, ctx, d) })),
  ].sort((x, y) => y.j - x.j);
  for (const job of jobs) await job.run();
  await archive(sql, ctx);
  log(`${COURRIERS_ENTRANTS.length} courriers entrants, ${COURRIERS_SORTANTS.length} courriers sortants, ${CERTIFICATS.length} demandes de certificat, ${DOCUMENTS.length} autres documents.`);
  return { seconds: Math.round((Date.now() - started) / 1000) };
}
