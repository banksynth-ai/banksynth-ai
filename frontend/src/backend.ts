// Client of the FastAPI back-end for the staff workspace (accounts, complaints, escalations...).
// Used when VITE_DEMO=false. The session token lives in sessionStorage: closing the tab signs out.
export class ApiError extends Error {
  constructor(public status: number, public detail: unknown) {
    super(typeof detail === "string" ? detail : `HTTP ${status}`);
  }
  /** "raison" field sent by the API (bad_password, locked, politique...) */
  get reason(): string | undefined {
    const d = this.detail as { raison?: string } | undefined;
    return d && typeof d === "object" ? d.raison : undefined;
  }
}

const KEY = "bs-token";
let token: string | null = (() => { try { return sessionStorage.getItem(KEY); } catch { return null; } })();

export function setToken(t: string | null) {
  token = t;
  try { if (t) sessionStorage.setItem(KEY, t); else sessionStorage.removeItem(KEY); } catch { /* storage unavailable */ }
}
export const hasToken = () => !!token;

export async function api<T = unknown>(method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", path: string, body?: unknown): Promise<T> {
  const used = token; // a 401 on an older token must not end the new session
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: { ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...(used ? { Authorization: `Bearer ${used}` } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "API injoignable");
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new ApiError(res.status, (data as { detail?: unknown }).detail ?? data);
    // Expired or revoked session: the auth layer listens and goes back to the sign-in page.
    if (res.status === 401 && used && used === token && !path.startsWith("/auth/connexion")) window.dispatchEvent(new CustomEvent("bs-unauthorized", { detail: err.reason }));
    else if (res.status >= 400 && res.status !== 401) window.dispatchEvent(new CustomEvent("bs-api-error", { detail: err }));
    throw err;
  }
  return data as T;
}

/** Human message for an API error, shown in toasts. */
export function errorText(e: unknown, lang: "fr" | "en"): string {
  if (!(e instanceof ApiError)) return lang === "fr" ? "Erreur inattendue" : "Unexpected error";
  if (e.status === 0) return lang === "fr" ? "L'API ne répond pas. Lancez le serveur (lancer_app.bat)." : "The API does not answer. Start the server.";
  if (e.status === 403) return lang === "fr" ? "Action réservée à un autre rôle." : "Action reserved to another role.";
  if (e.status === 409) return lang === "fr" ? "Conflit : cette donnée existe déjà ou l'action est interdite sur votre propre compte." : "Conflict: already exists or not allowed on your own account.";
  if (e.status === 422) {
    const d = e.detail as { erreurs?: string[] } | { msg: string }[];
    if (d && !Array.isArray(d) && d.erreurs) return (lang === "fr" ? "Mot de passe trop faible : " : "Weak password: ") + d.erreurs.join(", ");
    return lang === "fr" ? "Champs invalides." : "Invalid fields.";
  }
  if (e.status === 503) return lang === "fr" ? "Base de données indisponible." : "Database unavailable.";
  return typeof e.detail === "string" ? e.detail : `HTTP ${e.status}`;
}
