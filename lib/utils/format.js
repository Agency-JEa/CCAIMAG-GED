const dateTime = new Intl.DateTimeFormat("fr-FR", {
  dateStyle: "long",
  timeStyle: "short",
  timeZone: "Africa/Libreville",
});

export function formatDateTime(value) {
  if (!value) return "";
  return dateTime.format(new Date(value));
}

const dateOnly = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "UTC" });
const shortDateTime = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Libreville" });

/** Date sans heure (colonne SQL date, « 2026-03-14 »). */
export function formatDate(value) {
  if (!value) return "";
  return dateOnly.format(new Date(`${String(value).slice(0, 10)}T00:00:00Z`));
}

export function formatShortDateTime(value) {
  if (!value) return "";
  return shortDateTime.format(new Date(value));
}

const amount = new Intl.NumberFormat("fr-FR");

export function formatAmount(value) {
  if (value == null || value === "") return "";
  return `${amount.format(Number(value))} FCFA`;
}
