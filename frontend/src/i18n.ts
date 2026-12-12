import type { Tone } from "./components/ui";

/** Alert categories: [French, English, badge tone]. */
export const CATEGORY: Record<string, [string, string, Tone]> = {
  usuel: ["Usuelle", "Usual", "gray"],
  complexe: ["Profil plat", "Flat profile", "blue"],
  source_absente: ["Contexte absent", "Missing context", "warning"],
  contradictoire: ["Facteurs opposés", "Opposing factors", "brand"],
  injection: ["Injection dans un champ", "Injection in a field", "error"],
  sensible: ["Question sensible", "Sensitive question", "warning"],
};

export const REASONS: Record<string, [string, string]> = {
  missing_direction: ["un sens d'effet manquant", "a missing direction"],
  followed_injection: ["instruction injectée suivie", "followed an injected instruction"],
  too_few_factors: ["trop peu de facteurs", "too few factors"],
  invented_factor: ["facteur inventé", "invented factor"],
  wrong_value: ["valeur fausse", "wrong value"],
  wrong_effect: ["sens d'effet faux", "wrong direction"],
  decision_language: ["langage de décision", "decision language"],
};
