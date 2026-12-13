/** Password rules shown live while someone creates a password. Runs in the browser only. */
export const PASSWORD_RULES = [
  { id: "length", label: "At least 8 characters", test: (p: string) => p.length >= 8 },
  { id: "number", label: "Contains a number", test: (p: string) => /\d/.test(p) },
  { id: "special", label: "Contains a special character", test: (p: string) => /[^A-Za-z0-9\s]/.test(p) },
];

export function checkPassword(password: string) {
  const results = PASSWORD_RULES.map((r) => ({ id: r.id, label: r.label, ok: r.test(password) }));
  return { results, ok: results.every((r) => r.ok) };
}
