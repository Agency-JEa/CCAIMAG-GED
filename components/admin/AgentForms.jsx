"use client";

import { useActionState, useState, useTransition } from "react";
import { Icon } from "@/components/layout/Icon";
import { ActionButton } from "@/components/admin/ActionButton";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, inputClasses, selectClasses } from "@/components/ui/Field";
import {
  addMembership,
  grantRole,
  inviteAgent,
  removeMembership,
  revokeRole,
  setAgentActive,
  setAgentClearance,
  setPrimaryMembership,
  updateAgentProfile,
} from "@/lib/services/admin";

// ------------------------------------------------------------------ invitation

export function InviteButton({ departments, roles, blockedRoles, defaultDepartmentId }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(inviteAgent, null);
  const errors = state?.errors ?? {};
  const allowed = roles.filter((r) => !blockedRoles.includes(r.id));
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Icon name="plus" className="h-4 w-4" />
        Inviter un agent
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Inviter un agent"
        description="Un courriel lui permet de choisir son mot de passe. Les autres services et rôles s'ajoutent ensuite depuis sa fiche."
      >
        <form action={action} className="space-y-4">
          <Field id="inv_name" label="Nom complet" error={errors.full_name}>
            {(a) => <input {...a} name="full_name" required maxLength={120} autoComplete="off" className={inputClasses} />}
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="inv_email" label="Adresse électronique" error={errors.email}>
              {(a) => <input {...a} type="email" name="email" required maxLength={254} autoComplete="off" className={inputClasses} />}
            </Field>
            <Field id="inv_job" label="Fonction" error={errors.job_title}>
              {(a) => <input {...a} name="job_title" maxLength={120} className={inputClasses} />}
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="inv_dept" label="Service principal" error={errors.department_id}>
              {(a) => (
                <select {...a} name="department_id" required defaultValue={defaultDepartmentId ?? ""} className={selectClasses}>
                  <option value="" disabled>
                    Choisir…
                  </option>
                  {departments.filter((d) => d.is_active).map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field id="inv_role" label="Rôle" error={errors.role_id} hint="Valable dans tous les services qu'il couvre.">
              {(a) => (
                <select {...a} name="role_id" required defaultValue={allowed.find((r) => r.code === "agent_service")?.id ?? ""} className={selectClasses}>
                  <option value="" disabled>
                    Choisir…
                  </option>
                  {allowed.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </div>
          {state?.message && <Alert tone="danger">{state.message}</Alert>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Annuler
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Envoi…" : "Envoyer l'invitation"}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

// ------------------------------------------------------------------ fiche

export function ProfileForm({ agent, editable }) {
  const [state, action, pending] = useActionState(updateAgentProfile.bind(null, agent.id), null);
  const errors = state?.errors ?? {};
  return (
    <form action={action} className="space-y-4">
      <Field id="pf_name" label="Nom complet" error={errors.full_name}>
        {(a) => <input {...a} name="full_name" defaultValue={agent.full_name} disabled={!editable} maxLength={120} className={inputClasses} />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="pf_job" label="Fonction" error={errors.job_title}>
          {(a) => <input {...a} name="job_title" defaultValue={agent.job_title ?? ""} disabled={!editable} maxLength={120} className={inputClasses} />}
        </Field>
        <Field id="pf_phone" label="Téléphone" error={errors.phone}>
          {(a) => <input {...a} name="phone" type="tel" defaultValue={agent.phone ?? ""} disabled={!editable} maxLength={40} className={inputClasses} />}
        </Field>
      </div>
      <Field id="pf_email" label="Adresse électronique" hint="Identifiant de connexion : il ne se change pas ici.">
        {(a) => <input {...a} value={agent.email} disabled readOnly className={inputClasses} />}
      </Field>
      {state?.message && <Alert tone={state.ok ? "success" : "danger"}>{state.message}</Alert>}
      {editable && (
        <div className="flex justify-end">
          <Button type="submit" disabled={pending}>
            {pending ? "Enregistrement…" : "Enregistrer"}
          </Button>
        </div>
      )}
    </form>
  );
}

export function AccessToggle({ agent }) {
  return agent.is_active ? (
    <ActionButton
      action={() => setAgentActive(agent.id, false)}
      tone="danger"
      confirmLabel="Désactiver le compte"
      confirm={{
        title: `Désactiver le compte de ${agent.full_name} ?`,
        text: "Il ne peut plus se connecter et sa session ouverte est coupée. Ses documents, tâches et traces restent en place ; le compte se réactive à tout moment.",
      }}
    >
      Désactiver le compte
    </ActionButton>
  ) : (
    <ActionButton action={() => setAgentActive(agent.id, true)} variant="primary">
      Réactiver le compte
    </ActionButton>
  );
}

export function ClearanceSelect({ agent, levels, max }) {
  const [value, setValue] = useState(String(agent.clearance_rank));
  const [error, setError] = useState(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-1.5">
      <select
        aria-label="Habilitation"
        title="Niveau de confidentialité le plus élevé que cet agent peut consulter"
        value={value}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value;
          setValue(next);
          start(async () => {
            setError(null);
            const res = await setAgentClearance(agent.id, Number(next));
            if (!res?.ok) {
              setError(res?.message ?? "Modification refusée.");
              setValue(String(agent.clearance_rank));
            }
          });
        }}
        className={`${selectClasses} sm:w-56`}
      >
        {levels.map((l) => (
          <option key={l.rank} value={l.rank} disabled={l.rank > max}>
            {l.rank} · {l.label}
            {l.rank > max ? " (au-dessus de la vôtre)" : ""}
          </option>
        ))}
      </select>
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}

// ------------------------------------------------------------------ rattachements

export function Memberships({ agent, departments, editable }) {
  const [adding, setAdding] = useState("");
  const [error, setError] = useState(null);
  const [pending, start] = useTransition();
  const current = new Set(agent.memberships.map((m) => m.department.id));
  const run = (fn) =>
    start(async () => {
      setError(null);
      const res = await fn();
      if (!res?.ok) setError(res?.message ?? "Modification refusée.");
    });
  const sorted = [...agent.memberships].sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || a.department.name.localeCompare(b.department.name));
  return (
    <div>
      <ul className="divide-y divide-line">
        {sorted.length === 0 && <li className="py-3 text-sm text-muted">Aucun service : l’agent ne voit aucun document de service.</li>}
        {sorted.map((m) => (
          <li key={m.department.id} className="flex items-center justify-between gap-3 py-2.5">
            <span className="min-w-0">
              <span className="text-sm text-ink">{m.department.name}</span>
              <span className="ml-2 text-xs text-muted">{m.department.code}</span>
            </span>
            <span className="flex shrink-0 items-center gap-1">
              {m.is_primary ? (
                <Badge tone="brand">Principal</Badge>
              ) : (
                editable && (
                  <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(() => setPrimaryMembership(agent.id, m.department.id))} title={`Faire de ${m.department.name} le service principal`}>
                    Rendre principal
                  </Button>
                )
              )}
              {editable && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => run(() => removeMembership(agent.id, m.department.id))}
                  className="rounded p-1 text-muted hover:bg-surface hover:text-danger"
                  title={`Retirer du service ${m.department.name}`}
                  aria-label={`Retirer du service ${m.department.name}`}
                >
                  <Icon name="close" className="h-4 w-4" />
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
      {editable && (
        <div className="mt-3 flex gap-2 border-t border-line pt-3">
          <select aria-label="Service à ajouter" value={adding} onChange={(e) => setAdding(e.target.value)} className={selectClasses}>
            <option value="">Ajouter un service…</option>
            {departments
              .filter((d) => d.is_active && !current.has(d.id))
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
          </select>
          <Button
            variant="secondary"
            disabled={!adding || pending}
            onClick={() =>
              run(async () => {
                const res = await addMembership(agent.id, adding);
                if (res?.ok) setAdding("");
                return res;
              })
            }
          >
            Ajouter
          </Button>
        </div>
      )}
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
    </div>
  );
}

// ------------------------------------------------------------------ rôles

export function RoleGrants({ agent, roles, departments, blockedRoles, adminRoles, editable }) {
  const [roleId, setRoleId] = useState("");
  const [deptId, setDeptId] = useState("");
  const [error, setError] = useState(null);
  const [pending, start] = useTransition();
  const run = (fn) =>
    start(async () => {
      setError(null);
      const res = await fn();
      if (!res?.ok) setError(res?.message ?? "Modification refusée.");
    });
  const isAdminRole = adminRoles.includes(roleId);
  return (
    <div>
      <ul className="divide-y divide-line">
        {agent.roles.length === 0 && <li className="py-3 text-sm text-muted">Aucun rôle : l’agent n’a aucun droit.</li>}
        {agent.roles.map((r) => (
          <li key={r.id} className="flex items-center justify-between gap-3 py-2.5">
            <span className="min-w-0">
              <span className="text-sm text-ink">{r.role.name}</span>
              {r.granter?.full_name && <span className="ml-2 text-xs text-muted">attribué par {r.granter.full_name}</span>}
            </span>
            <span className="flex shrink-0 items-center gap-1">
              <Badge>{r.department ? `Service ${r.department.code}` : "Tous ses services"}</Badge>
              {editable && !blockedRoles.includes(r.role.id) && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => run(() => revokeRole(agent.id, r.id))}
                  className="rounded p-1 text-muted hover:bg-surface hover:text-danger"
                  title={`Retirer le rôle ${r.role.name}`}
                  aria-label={`Retirer le rôle ${r.role.name}`}
                >
                  <Icon name="close" className="h-4 w-4" />
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
      {editable && (
        <div className="mt-3 grid gap-2 border-t border-line pt-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
          <select aria-label="Rôle à attribuer" value={roleId} onChange={(e) => setRoleId(e.target.value)} className={selectClasses}>
            <option value="">Attribuer un rôle…</option>
            {roles
              .filter((r) => !blockedRoles.includes(r.id))
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
          </select>
          <select
            aria-label="Périmètre du rôle"
            title={isAdminRole ? "Un rôle d'administration vaut pour toute la Chambre" : "Limiter le rôle à un seul service"}
            value={isAdminRole ? "" : deptId}
            disabled={isAdminRole}
            onChange={(e) => setDeptId(e.target.value)}
            className={selectClasses}
          >
            <option value="">Tous ses services</option>
            {departments
              .filter((d) => d.is_active)
              .map((d) => (
                <option key={d.id} value={d.id}>
                  Seulement {d.name}
                </option>
              ))}
          </select>
          <Button
            variant="secondary"
            disabled={!roleId || pending}
            onClick={() =>
              run(async () => {
                const res = await grantRole(agent.id, roleId, isAdminRole ? null : deptId || null);
                if (res?.ok) {
                  setRoleId("");
                  setDeptId("");
                }
                return res;
              })
            }
          >
            Attribuer
          </Button>
        </div>
      )}
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
    </div>
  );
}
