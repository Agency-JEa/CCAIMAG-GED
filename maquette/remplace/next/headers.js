export async function cookies() {
  const all = Object.fromEntries(document.cookie.split("; ").filter(Boolean).map((c) => c.split("=")));
  return { get: (name) => (name in all ? { name, value: all[name] } : undefined), getAll: () => Object.entries(all).map(([name, value]) => ({ name, value })), set() {} };
}
export const headers = async () => new Headers();
