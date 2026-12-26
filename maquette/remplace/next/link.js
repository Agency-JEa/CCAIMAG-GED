"use client";

import { naviguer } from "@/maquette/navigation";

export default function Link({ href, replace, scroll, prefetch, onClick, ...props }) {
  void prefetch;
  return (
    <a
      {...props}
      href={href}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        if ((props.target && props.target !== "_self") || !href.startsWith("/")) return;
        e.preventDefault();
        naviguer(href, { replace, scroll });
      }}
    />
  );
}
