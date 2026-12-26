"use client";

import { useState, useTransition } from "react";
import { Icon } from "@/components/layout/Icon";
import { Alert } from "@/components/ui/Alert";
import { Button, buttonClasses } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, inputClasses, selectClasses, textareaClasses } from "@/components/ui/Field";
import { companyWhatsapp, fillMessage, TEMPLATES } from "@/lib/messages/model";
import { prepareDirectMessage } from "@/lib/services/messages";

// Écrire à une entreprise : le message est rédigé, WhatsApp ou la messagerie s'ouvre, l'agent envoie.
export function WriteButton({ company, year, template = "relance", size, compact = false }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" size={size} onClick={() => setOpen(true)} title={`Écrire à ${company.legal_name} (WhatsApp ou e-mail)`} aria-label={`Écrire à ${company.legal_name}`}>
        <Icon name="send" className="h-4 w-4" />
        {!compact && "Écrire"}
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={`Écrire à ${company.legal_name}`}>
        <WriteForm company={company} year={year} template={template} onClose={() => setOpen(false)} />
      </Dialog>
    </>
  );
}

function WriteForm({ company, year, template, onClose }) {
  const number = companyWhatsapp(company);
  const fill = (text) => fillMessage(text, { legal_name: company.legal_name, representative: company.legal_representative, year });
  const [channel, setChannel] = useState(number ? "whatsapp" : "email");
  const [choice, setChoice] = useState(template);
  const [subject, setSubject] = useState(fill(TEMPLATES[template].subject));
  const [body, setBody] = useState(fill(TEMPLATES[template].body));
  const [state, setState] = useState({});
  const [pending, startTransition] = useTransition();
  const targets = { whatsapp: number && `+${number}`, email: company.email };

  if (!number && !company.email) {
    return (
      <div className="space-y-4">
        <Alert tone="warning">Cette fiche n&apos;a ni e-mail ni numéro mobile à 9 chiffres (077 12 34 56).</Alert>
        <a href={`/entreprises/${company.id}/modifier`} className={buttonClasses({ className: "w-full" })}>
          Compléter la fiche
        </a>
      </div>
    );
  }

  function send() {
    // L'onglet s'ouvre pendant le clic : le navigateur le bloquerait après l'attente du serveur.
    const tab = channel === "whatsapp" ? window.open("", "_blank") : null;
    startTransition(async () => {
      const result = await prepareDirectMessage(company.id, { channel, subject, body });
      if (!result.url) {
        tab?.close();
        setState(result);
        return;
      }
      if (channel === "email") window.location.href = result.url;
      else if (tab) {
        tab.opener = null;
        tab.location.href = result.url;
        onClose();
        return;
      }
      setState({ url: result.url });
    });
  }

  return (
    <div className="space-y-4">
      {state.message && <Alert tone="danger">{state.message}</Alert>}
      {state.url && (
        <Alert tone="success">
          Message prêt.{" "}
          <a href={state.url} target="_blank" rel="noopener noreferrer" className="font-medium underline">
            Ouvrir de nouveau
          </a>
        </Alert>
      )}
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Moyen">
        {[
          ["whatsapp", "WhatsApp"],
          ["email", "E-mail"],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={channel === key}
            disabled={!targets[key]}
            onClick={() => setChannel(key)}
            className={`min-w-0 rounded-lg border px-3 py-2 text-left text-sm disabled:opacity-50 ${channel === key ? "border-brand-500 bg-brand-50 text-brand-800" : "border-line text-ink hover:bg-surface"}`}
          >
            <span className="block font-medium">{label}</span>
            <span className="block truncate text-xs text-muted">{targets[key] ?? "Non renseigné"}</span>
          </button>
        ))}
      </div>
      <Field id="message-template" label="Modèle">
        {(a11y) => (
          <select
            {...a11y}
            value={choice}
            onChange={(e) => {
              setChoice(e.target.value);
              setSubject(fill(TEMPLATES[e.target.value]?.subject ?? ""));
              setBody(fill(TEMPLATES[e.target.value]?.body ?? ""));
            }}
            className={selectClasses}
          >
            {Object.entries(TEMPLATES).map(([key, t]) => (
              <option key={key} value={key}>{t.label}</option>
            ))}
            <option value="libre">Message libre</option>
          </select>
        )}
      </Field>
      {channel === "email" && <Field id="message-subject" label="Objet">{(a11y) => <input {...a11y} value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} className={inputClasses} />}</Field>}
      <Field id="message-body" label="Message">{(a11y) => <textarea {...a11y} rows={9} maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} className={textareaClasses} />}</Field>
      <Button onClick={send} disabled={pending || !body.trim()} className="w-full">
        {channel === "whatsapp" ? "Ouvrir WhatsApp" : "Ouvrir la messagerie"}
      </Button>
    </div>
  );
}
