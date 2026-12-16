// Champ de formulaire accessible : libellé relié, message d'erreur annoncé.
export function Field({ id, label, error, hint, children }) {
  const describedBy = [error ? `${id}-error` : null, hint ? `${id}-hint` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-ink">
        {label}
      </label>
      {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": describedBy })}
      {hint && !error && (
        <p id={`${id}-hint`} className="text-xs text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export const inputClasses =
  "block w-full h-10 rounded-lg border border-line bg-panel px-3 text-base sm:text-sm text-ink placeholder:text-muted/70 " +
  "focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100 aria-[invalid=true]:border-danger";

export const selectClasses =
  "block w-full h-10 rounded-lg border border-line bg-panel px-3 text-base sm:text-sm text-ink " +
  "focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100 aria-[invalid=true]:border-danger";

export const textareaClasses =
  "block w-full min-h-24 rounded-lg border border-line bg-panel px-3 py-2 text-base sm:text-sm text-ink placeholder:text-muted/70 " +
  "focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100 aria-[invalid=true]:border-danger";
