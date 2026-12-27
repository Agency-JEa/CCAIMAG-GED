"use client";

import { useState } from "react";
import { Icon } from "@/components/layout/Icon";

// Champ mot de passe avec un bouton pour afficher ou masquer la saisie.
export function PasswordInput({ className = "", ...props }) {
  const [visible, setVisible] = useState(false);
  const label = visible ? "Masquer le mot de passe" : "Afficher le mot de passe";

  return (
    <div className="relative">
      <input {...props} type={visible ? "text" : "password"} className={`${className} pr-11`} />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={label}
        aria-pressed={visible}
        title={label}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-100"
      >
        <Icon name={visible ? "eyeOff" : "eye"} className="h-[18px] w-[18px]" />
      </button>
    </div>
  );
}
