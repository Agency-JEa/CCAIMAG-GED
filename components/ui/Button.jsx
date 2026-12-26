const VARIANTS = {
  primary: "bg-accent text-on-accent shadow-sm hover:bg-accent-hover disabled:opacity-50",
  secondary: "bg-panel text-ink border border-line shadow-[var(--shadow-pill)] hover:bg-surface disabled:text-muted",
  danger: "bg-danger text-panel hover:opacity-90 disabled:opacity-50",
  ghost: "text-ink hover:bg-surface",
};

const SIZES = {
  sm: "h-8 px-3 text-sm",
  md: "h-10 px-4 text-sm",
  lg: "h-11 px-5 text-base",
};

export function buttonClasses({ variant = "primary", size = "md", className = "" } = {}) {
  return [
    "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium transition-colors select-none",
    "disabled:cursor-not-allowed",
    VARIANTS[variant],
    SIZES[size],
    className,
  ].join(" ");
}

export function Button({ variant, size, className, type = "button", ...props }) {
  return <button type={type} className={buttonClasses({ variant, size, className })} {...props} />;
}
