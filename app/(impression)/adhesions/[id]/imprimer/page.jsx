import Image from "next/image";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PrintButton } from "@/components/memberships/PrintButton";
import { can, requireUser } from "@/lib/auth/session";
import { getCompanyReferences } from "@/lib/data/companies";
import { getApplication } from "@/lib/data/memberships";
import { BRANCHES, branchText, CONTACT_ROLES, ENTITY_TYPES, KINDS, PAYMENT_METHODS, PIECES, REGIMES, REVENUE_BRACKETS } from "@/lib/memberships/form";
import { formatAmount } from "@/lib/utils/format";
import styles from "./imprimer.module.css";

export const metadata = { title: "Formulaire d'adhésion" };

const frDate = (v) => (v ? String(v).slice(0, 10).split("-").reverse().join("/") : "");

function Line({ label, value, wide }) {
  return (
    <div className={wide ? styles.wide : styles.line}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function Section({ title, children }) {
  return (
    <section className={styles.section}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

const Check = ({ on, children }) => (
  <span className={styles.check}>
    <span aria-hidden="true">{on ? "☒" : "☐"}</span> {children}
  </span>
);

async function Content({ params }) {
  const ctx = await requireUser();
  if (!can(ctx, "memberships.manage")) notFound();
  const [a, refs] = await Promise.all([params.then(({ id }) => getApplication(id)), getCompanyReferences()]);
  if (!a) notFound();
  const f = a.form;
  const L = refs.labels;
  const withDate = (n, d) => [n, d && `du ${frDate(d)}`].filter(Boolean).join(" ");
  const money = (v) => (v == null ? "" : formatAmount(v));

  return (
    <>
      <PrintButton />
      <article className={styles.sheet}>
        <header className={styles.header}>
          <Image src="/marque/logo-ccaimag.png" alt="CCAIMAG" width={150} height={75} className={styles.logo} priority />
          <div>
            <h1>Formulaire d&apos;adhésion</h1>
            <p>
              Dossier {a.reference} · Année {a.year}
            </p>
          </div>
        </header>

        <p className={styles.checks}>
          {Object.entries(ENTITY_TYPES).map(([k, v]) => <Check key={k} on={a.entity_type === k}>{v}</Check>)}
          {Object.entries(KINDS).map(([k, v]) => <Check key={k} on={a.kind === k}>{v}</Check>)}
        </p>

        <Section title="1. Informations générales">
          <dl className={styles.grid}>
            <Line wide label="Raison sociale" value={f.legal_name} />
            <Line label="Sigle" value={f.trade_name} />
            <Line label="Statut juridique" value={L.legalForms[f.legal_form_code]} />
            <Line label="Adresse" value={f.address} />
            <Line label="Ville, province" value={[f.city, L.provinces[f.province_code]].filter(Boolean).join(", ")} />
            <Line label="Téléphone" value={f.phone} />
            <Line label="WhatsApp" value={f.whatsapp} />
            <Line label="E-mail" value={f.email} />
            <Line label="Site web" value={f.website} />
            <Line label="Fax" value={f.fax} />
            <Line label="Code postal" value={f.postal_code} />
            <Line label="Date de création" value={frDate(f.founded_on)} />
            <Line label="N° CNSS" value={withDate(f.cnss_number, f.cnss_date)} />
            <Line label="N° RCCM" value={withDate(f.rccm_number, f.rccm_date)} />
            <Line label="N° NIF" value={withDate(f.tax_id, f.tax_id_date)} />
            <Line label="N° statistique" value={f.statistical_number} />
            <Line label="Capital social" value={money(f.capital)} />
            <Line wide label="Répartition du capital" value={f.capital_split} />
            <Line label="Chiffre d'affaires, tranche" value={REVENUE_BRACKETS[f.revenue_bracket]} />
            <Line label="Local" value={money(f.revenue_local)} />
            <Line label="National" value={money(f.revenue_national)} />
            <Line label="Export" value={money(f.revenue_international)} />
          </dl>
        </Section>

        <Section title="2. Mandataire et contacts">
          <dl className={styles.grid}>
            <Line label="Mandataire" value={f.legal_representative} />
            <Line label="Nationalité" value={f.nationality} />
          </dl>
          <table className={styles.table}>
            <thead>
              <tr><th>Fonction</th><th>Nom</th><th>Téléphone</th><th>E-mail</th></tr>
            </thead>
            <tbody>
              {CONTACT_ROLES.map((role) => {
                const c = f.contacts?.find((x) => x.role === role);
                return (
                  <tr key={role}><td>{role}</td><td>{c?.full_name}</td><td>{c?.phone}</td><td>{c?.email}</td></tr>
                );
              })}
            </tbody>
          </table>
        </Section>

        <Section title="3. Filiales">
          <dl>
            {BRANCHES.map(([key, label]) => {
              const b = f.branches?.[key];
              return <Line wide key={key} label={label} value={[branchText(b), b?.landmark, b?.postal_code].filter(Boolean).join(", ")} />;
            })}
          </dl>
        </Section>

        <Section title="4. Activités et 5. Personnel">
          <dl className={styles.grid}>
            <Line wide label="Activités principales" value={f.activity_label} />
            <Line wide label="Activités secondaires" value={f.secondary_activities} />
            <Line label="Nationaux" value={[f.employees_women != null && `${f.employees_women} F`, f.employees_men != null && `${f.employees_men} H`].filter(Boolean).join(", ")} />
            <Line label="Étrangers" value={[f.foreign_ceeac != null && `CEEAC ${f.foreign_ceeac}`, f.foreign_other != null && `autres ${f.foreign_other}`, f.foreign_other_detail].filter(Boolean).join(", ")} />
          </dl>
        </Section>

        <Section title="6. Paiement et pièces">
          <dl className={styles.grid}>
            <Line label="Cotisation" value={[money(a.amount), REGIMES[a.fee_regime]?.toLowerCase()].filter(Boolean).join(", ")} />
            <Line label="Reçu ou transaction" value={[a.receipt_reference, frDate(a.paid_on)].filter(Boolean).join(", ")} />
          </dl>
          <p className={styles.checks}>{Object.entries(PAYMENT_METHODS).map(([k, v]) => <Check key={k} on={a.payment_method === k}>{v}</Check>)}</p>
          <p className={styles.checks}>{PIECES[a.entity_type].map(([k, v]) => <Check key={k} on={a.pieces.includes(k)}>{v}</Check>)}</p>
        </Section>

        <Section title="Attentes vis-à-vis de la Chambre">
          <dl>
            {[1, 2, 3].map((n) => <Line wide key={n} label={String(n)} value={f[`expectation_${n}`]} />)}
          </dl>
        </Section>

        <Section title="Cadre réservé à la Chambre">
          <dl className={styles.grid}>
            <Line label="Section" value={L.sectors[f.sector_code]} />
            <Line label="Catégorie" value={L.categories[f.category_code]} />
            <Line wide label="N° d'identification consulaire" value={a.company?.consular_number ?? f.consular_number} />
          </dl>
        </Section>

        <div className={styles.signatures}>
          <p>Date : {frDate(a.signed_on) || "....................................."}</p>
          <p>Signature et cachet de l&apos;entreprise</p>
          <p>Visa CCAIMAG</p>
        </div>
        <footer className={styles.footer}>
          Chambre de Commerce du Gabon, établissement public. 12, avenue Augustin Boumah, Nombakélé, B.P. 2234 Libreville. adgccaimag@gmail.com
        </footer>
      </article>
    </>
  );
}

export default function PrintPage({ params }) {
  return (
    <main className={styles.page}>
      <Suspense fallback={null}>
        <Content params={params} />
      </Suspense>
    </main>
  );
}
