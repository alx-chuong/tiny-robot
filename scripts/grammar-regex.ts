// The compact grammar has no recursion, so expanding its rules into the root
// gives a regex. Literals are escaped; character classes use the same syntax.
export const grammarRegex = (grammar: string): RegExp => {
  const rules = new Map(grammar.trim().split("\n").map(line => {
    const [name, body] = line.split(" ::= ");
    return [name ?? "", body ?? ""] as const;
  }));
  const expand = (body: string): string => body.replace(/"((?:[^"\\]|\\.)*)"|\[(?:[^\]\\]|\\.)*\]|[A-Za-z][A-Za-z0-9-]*|\(|\s+/g,
    (m, lit: string | undefined) => lit !== undefined ? lit.replace(/\\(.)/g, "$1").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      : m.startsWith("[") ? m : m === "(" ? "(?:" : /^\s+$/.test(m) ? "" : `(?:${expand(rules.get(m) ?? `MISSING-${m}`)})`);
  return new RegExp(`^${expand(rules.get("root") ?? "")}$`, "u");
};
