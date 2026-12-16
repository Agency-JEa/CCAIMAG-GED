"use client";

import { createClient } from "@/lib/supabase/browser";

// Côté navigateur : empreinte du fichier et envoi direct au stockage privé, au seul chemin
// que le serveur a réservé (la règle du stockage refuse tout autre chemin).

export async function sha256Hex(file) {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function uploadReserved(path, file, mime) {
  const supabase = createClient();
  const { error } = await supabase.storage.from("documents").upload(path, file, { contentType: mime, upsert: false });
  if (error) {
    const tooBig = /size|exceeded|too large/i.test(error.message ?? "");
    return { message: tooBig ? "Fichier trop volumineux pour le stockage." : "L'envoi du fichier a échoué. Vérifiez la connexion et réessayez." };
  }
  return { ok: true };
}
