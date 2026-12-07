// Groupes suggérés d'après les préfixes des chemins (jamais imposés).

/** Préfixes candidats d'un chemin : 1er segment s'il y a des « / », sinon 1 ou 2 premiers mots séparés par « - ». */
function candidates(rel: string): string[] {
  if (rel.includes("/")) return [rel.split("/")[0]];
  const words = rel.split("-");
  const out: string[] = [];
  for (let n = Math.min(2, words.length - 1); n >= 1; n--) out.push(words.slice(0, n).join("-"));
  return out;
}

/** Pour chaque chemin sans groupe, le préfixe partagé par au moins deux routes (le plus long). */
export function suggestGroups(paths: string[]): Map<string, string> {
  const count = new Map<string, number>();
  for (const p of paths) for (const c of candidates(p)) count.set(c, (count.get(c) ?? 0) + 1);
  const out = new Map<string, string>();
  for (const p of paths) {
    const best = candidates(p).find((c) => (count.get(c) ?? 0) >= 2);
    if (best) out.set(p, best);
  }
  return out;
}
