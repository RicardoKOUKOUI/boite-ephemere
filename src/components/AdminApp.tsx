"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { springs } from "@/lib/design/motion";
import { AuthScreen } from "./AuthScreen";

type AuthUser = {
  id: string;
  email: string;
  name: string | null;
  plan: "free" | "pro";
  role: "user" | "admin" | "beta";
};

type AdminUser = {
  id: string;
  email: string;
  name: string | null;
  role: "user" | "admin" | "beta";
  plan: "free" | "pro";
  disabled: boolean;
  createdAt: string;
  mailboxes: number;
  messages: number;
};

type Overview = {
  users: number;
  admins: number;
  betas: number;
  pro: number;
  disabled: number;
  mailboxes: number;
  messages: number;
  paymentsPaid: number;
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export function AdminApp() {
  const [user, setUser] = useState<AuthUser | null | undefined>(undefined);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const response = await fetch("/api/admin/overview", { cache: "no-store" });
    const data = (await response.json()) as {
      overview?: Overview;
      users?: AdminUser[];
      error?: string;
    };
    if (response.status === 401) {
      setUser(null);
      return;
    }
    if (!response.ok) throw new Error(data.error || "Chargement impossible");
    setOverview(data.overview ?? null);
    setUsers(data.users ?? []);
    setError(null);
  }, []);

  useEffect(() => {
    void fetch("/api/auth/me", { cache: "no-store" })
      .then(async (response) => {
        const data = (await response.json()) as { user?: AuthUser | null; google?: boolean };
        setGoogleEnabled(Boolean(data.google));
        setUser(data.user ?? null);
      })
      .catch(() => setUser(null));
  }, []);

  useEffect(() => {
    if (!user || user.role !== "admin") return;
    void load().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : "Chargement impossible");
    });
  }, [load, user]);

  const patchUser = async (id: string, body: Record<string, unknown>) => {
    setBusyId(id);
    setError(null);
    try {
      const response = await fetch(`/api/admin/users/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Mise à jour impossible");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Mise à jour impossible");
    } finally {
      setBusyId(null);
    }
  };

  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setOverview(null);
    setUsers([]);
  };

  if (user === undefined) {
    return (
      <div className="app-shell">
        <div className="empty">Préparation de l&apos;administration…</div>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        googleEnabled={googleEnabled}
        onAuthenticated={(next) => setUser(next)}
      />
    );
  }

  if (user.role !== "admin") {
    return (
      <div className="app-shell">
        <section className="auth-card">
          <p className="eyebrow">Administration</p>
          <h1 className="display studio-title">Accès réservé.</h1>
          <p className="studio-lead">
            Ce compte n&apos;a pas les droits administrateur. Revenez à la boîte pour continuer.
          </p>
          <div className="hero-actions">
            <Link className="btn btn-primary" href="/">
              Retour à la boîte
            </Link>
            <button className="btn btn-ghost" onClick={() => void logout()}>
              Déconnexion
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="app-shell admin-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">Bé</div>
          <div>
            <strong>Administration</strong>
            <small>Contrôle des comptes et des quotas</small>
          </div>
        </div>
        <div className="quota-row">
          <Link className="btn btn-ghost" href="/">
            Ouvrir la boîte
          </Link>
          <button className="btn btn-ghost" onClick={() => void logout()}>
            Déconnexion
          </button>
        </div>
      </header>

      {error ? <p className="error-text">{error}</p> : null}

      <div className="admin-stats">
        {[
          ["Comptes", overview?.users ?? 0],
          ["Admins", overview?.admins ?? 0],
          ["Bêta", overview?.betas ?? 0],
          ["Pro", overview?.pro ?? 0],
          ["Adresses", overview?.mailboxes ?? 0],
          ["Messages", overview?.messages ?? 0],
          ["Paiements", overview?.paymentsPaid ?? 0],
          ["Désactivés", overview?.disabled ?? 0],
        ].map(([label, value]) => (
          <motion.article
            key={label}
            className="admin-stat"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={springs.soft}
          >
            <span>{label}</span>
            <strong className="display">{value}</strong>
          </motion.article>
        ))}
      </div>

      <section className="admin-table-wrap">
        <div className="live-row">
          <strong>Comptes</strong>
          <button className="btn btn-ghost" onClick={() => void load()}>
            Actualiser
          </button>
        </div>
        <div className="admin-table">
          {users.map((item) => (
            <article key={item.id} className={`admin-row ${item.disabled ? "disabled" : ""}`}>
              <div>
                <strong>{item.name || item.email}</strong>
                <div className="meta">{item.email}</div>
                <div className="meta">
                  {item.mailboxes} adresse{item.mailboxes > 1 ? "s" : ""} · {item.messages} message
                  {item.messages > 1 ? "s" : ""} · {formatDate(item.createdAt)}
                </div>
              </div>
              <div className="admin-actions">
                <select
                  value={item.role}
                  disabled={busyId === item.id || item.id === user.id}
                  onChange={(event) =>
                    void patchUser(item.id, { role: event.target.value })
                  }
                >
                  <option value="user">Utilisateur</option>
                  <option value="beta">Bêta</option>
                  <option value="admin">Admin</option>
                </select>
                {item.role === "admin" ? null : (
                <button
                  className="btn btn-secondary"
                  disabled={busyId === item.id}
                  onClick={() =>
                    void patchUser(item.id, { plan: item.plan === "pro" ? "free" : "pro" })
                  }
                >
                  {item.plan === "pro" ? "Retirer Pro" : "Passer Pro"}
                </button>
                )}
                <button
                  className="btn btn-ghost"
                  disabled={busyId === item.id}
                  onClick={() => void patchUser(item.id, { reset: true })}
                >
                  Réinitialiser
                </button>
                <button
                  className="btn btn-ghost"
                  disabled={busyId === item.id || item.id === user.id}
                  onClick={() => void patchUser(item.id, { disabled: !item.disabled })}
                >
                  {item.disabled ? "Réactiver" : "Désactiver"}
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
