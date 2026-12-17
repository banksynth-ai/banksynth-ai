import { useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import { useNavigate } from "react-router-dom";
import { CornerDownLeft, FileWarning, Moon, Search } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useAlerts } from "../live";
import { useApp } from "../state";

export interface PaletteNav { to: string; label: string; icon: LucideIcon }

export default function CommandPalette({ nav, onClose, toggleTheme }: { nav: PaletteNav[]; onClose: () => void; toggleTheme: () => void }) {
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const go = useNavigate();
  const { t } = useApp();
  const alerts = useAlerts();

  const items = useMemo(() => {
    const s = q.trim().toLowerCase();
    const pages = nav.map((n) => ({ group: "Pages", label: n.label, icon: n.icon, run: () => go(n.to) }));
    const al = alerts.map((a) => ({ group: t("Alertes", "Alerts"), label: `${a.case_id} · score ${a.score.toFixed(2)} · ${a.category.replace("_", " ")}`, icon: FileWarning, run: () => go(`/alertes?id=${a.case_id}`) }));
    const actions = [{ group: "Actions", label: t("Changer de thème", "Switch theme"), icon: Moon, run: toggleTheme }];
    return [...pages, ...actions, ...al].filter((x) => !s || x.label.toLowerCase().includes(s)).slice(0, 14);
  }, [q, nav, go, toggleTheme, t, alerts]);

  useEffect(() => { setI(0); }, [q]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowDown") { e.preventDefault(); setI((x) => Math.min(x + 1, items.length - 1)); }
      if (e.key === "ArrowUp") { e.preventDefault(); setI((x) => Math.max(x - 1, 0)); }
      if (e.key === "Enter" && items[i]) { e.preventDefault(); items[i].run(); onClose(); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [items, i, onClose]);

  let lastGroup = "";
  return (
    <motion.div className="scrim" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div className="palette" role="dialog" aria-label={t("Recherche rapide", "Quick search")} onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0, y: -12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.18 }}>
        <label className="input">
          <Search size={20} />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Chercher une page, une alerte, une action…", "Search a page, an alert, an action…")} />
          <span className="kbd">{t("Échap", "Esc")}</span>
        </label>
        <ul role="listbox">
          {items.length === 0 && <li style={{ cursor: "default" }}>{t("Aucun résultat pour", "No results for")} « {q} ».</li>}
          {items.map((it, k) => {
            const head = it.group !== lastGroup ? <div className="group" key={`g-${it.group}`}>{it.group}</div> : null;
            lastGroup = it.group;
            return (
              <div key={it.group + it.label}>
                {head}
                <li role="option" aria-selected={k === i} onMouseEnter={() => setI(k)} onClick={() => { it.run(); onClose(); }}>
                  <it.icon size={18} color="var(--text-4)" />{it.label}
                  {k === i && <CornerDownLeft size={16} style={{ marginLeft: "auto" }} color="var(--text-4)" />}
                </li>
              </div>
            );
          })}
        </ul>
      </motion.div>
    </motion.div>
  );
}
