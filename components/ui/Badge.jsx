const TONES = {
  neutral: "bg-surface text-muted border-line",
  brand: "bg-brand-50 text-brand-700 border-brand-100",
  success: "bg-success-soft text-success border-success-line",
  warning: "bg-warning-soft text-warning border-warning-line",
  danger: "bg-danger-soft text-danger border-danger-line",
};

export function Badge({ tone = "neutral", children }) {
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium ${TONES[tone]}`}>
      {children}
    </span>
  );
}
