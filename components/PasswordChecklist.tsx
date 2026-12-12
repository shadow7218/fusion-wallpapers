"use client";

import { Check, Circle, X } from "lucide-react";
import { checkPassword } from "@/lib/password-rules";

/** Live list of password requirements: grey while empty, red when missing, green + tick when met. */
export default function PasswordChecklist({ password, show }: { password: string; show: boolean }) {
  if (!show) return null;
  const { results } = checkPassword(password);
  const started = password.length > 0;
  return (
    <ul
      className="mt-2 space-y-1.5 rounded-2xl border border-white/10 bg-black/40 px-3 py-2.5 animate-in fade-in slide-in-from-top-1 duration-200"
      aria-live="polite"
    >
      {results.map((r) => (
        <li
          key={r.id}
          className={`flex items-center gap-2 text-[12px] transition-colors duration-200 ${
            r.ok ? "text-emerald-400" : started ? "text-red-300" : "text-white/55"
          }`}
        >
          {r.ok ? (
            <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={3} />
          ) : started ? (
            <X className="h-3.5 w-3.5 shrink-0" strokeWidth={3} />
          ) : (
            <Circle className="h-3.5 w-3.5 shrink-0" />
          )}
          <span>{r.label}</span>
        </li>
      ))}
    </ul>
  );
}
