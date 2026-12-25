"use client";

import { motion } from "motion/react";
import { FormEvent, useState } from "react";
import { springs } from "@/lib/design/motion";

type AuthUser = {
  id: string;
  email: string;
  name: string | null;
  plan: "free" | "pro";
  role: "user" | "admin" | "beta";
};

export function AuthScreen({
  googleEnabled,
  notice,
  onAuthenticated,
}: {
  googleEnabled: boolean;
  notice?: string | null;
  onAuthenticated: (user: AuthUser) => void;
}) {
  const [mode, setMode] = useState<"login" | "register">("register");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(notice ?? null);
  const [pending, setPending] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const response = await fetch(mode === "register" ? "/api/auth/register" : "/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, name }),
      });
      const data = (await response.json()) as { user?: AuthUser; error?: string };
      if (!response.ok || !data.user) throw new Error(data.error || "Connexion impossible");
      onAuthenticated(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Connexion impossible");
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="app-shell auth-shell">
      <motion.div
        className="paper-light"
        aria-hidden="true"
        animate={{ x: [0, -24, 12, 0], y: [0, 18, -10, 0] }}
        transition={{ duration: 18, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.section
        className="auth-card"
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={springs.scene}
      >
        <div className="brand">
          <div className="brand-mark">Bé</div>
          <div>
            <strong>Boîte Éphémère</strong>
            <small>Atelier d&apos;adresses temporaires</small>
          </div>
        </div>
        <p className="eyebrow">Offre gratuite</p>
        <h1 className="display studio-title">Connectez-vous pour ouvrir votre boîte.</h1>
        <p className="studio-lead">
          L&apos;offre gratuite, 3 adresses et 10 messages, s&apos;ouvre après connexion.
          Vous pouvez continuer avec Google ou avec votre e-mail.
        </p>

        <button
          type="button"
          className={`btn btn-google ${googleEnabled ? "" : "disabled"}`}
          onClick={() => {
            if (!googleEnabled) {
              setError(
                "La connexion Google n'est pas encore configurée. Utilisez votre e-mail pour le moment.",
              );
              return;
            }
            window.location.href = "/api/auth/google";
          }}
        >
          Continuer avec Google
        </button>

        <div className="auth-divider">ou avec votre e-mail</div>

        <div className="auth-tabs">
          <button
            type="button"
            className={`btn ${mode === "register" ? "btn-primary" : "btn-ghost"}`}
            onClick={() => setMode("register")}
          >
            Créer un compte
          </button>
          <button
            type="button"
            className={`btn ${mode === "login" ? "btn-primary" : "btn-ghost"}`}
            onClick={() => setMode("login")}
          >
            J&apos;ai déjà un compte
          </button>
        </div>

        <form onSubmit={(event) => void submit(event)}>
          {mode === "register" ? (
            <label className="field">
              Nom
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Camille Moreau"
                autoComplete="name"
              />
            </label>
          ) : null}
          <label className="field">
            E-mail
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="vous@exemple.fr"
              autoComplete="email"
              required
            />
          </label>
          <label className="field">
            Mot de passe
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="8 caractères minimum"
              autoComplete={mode === "register" ? "new-password" : "current-password"}
              required
              minLength={8}
            />
          </label>
          {error ? <p className="error-text">{error}</p> : null}
          <button className="btn btn-primary auth-submit" type="submit" disabled={pending}>
            {pending
              ? "Patientez…"
              : mode === "register"
                ? "Créer mon compte gratuit"
                : "Me connecter"}
          </button>
        </form>
      </motion.section>
    </div>
  );
}
