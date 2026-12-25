"use client";

import { AnimatePresence, MotionConfig, motion } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  inboxEnter,
  mailArrive,
  springs,
  studioEnter,
  toastMotion,
} from "@/lib/design/motion";
import { formatXof, PRO_PLANS } from "@/lib/plans";
import { AuthScreen } from "./AuthScreen";

type Mailbox = { id: string; address: string; createdAt: string };
type MessageListItem = {
  id: string;
  mailboxId: string;
  fromAddress: string;
  fromName: string | null;
  subject: string;
  intro: string | null;
  otpCode: string | null;
  receivedAt: string;
  seen: boolean;
};
type MessageDetail = MessageListItem & { textBody: string; htmlBody: string };
type AuthUser = {
  id: string;
  email: string;
  name: string | null;
  plan: "free" | "pro";
  role: "user" | "admin" | "beta";
};
type AppState = {
  plan: "free" | "pro";
  access: "free" | "beta" | "pro" | "admin";
  quotas: {
    mailboxesUsed: number;
    mailboxesLimit: number;
    messagesUsed: number;
    messagesLimit: number;
  };
  mailboxes: Mailbox[];
  messages: MessageListItem[];
  lockedCount: number;
  mailboxLimitReached: boolean;
  messageLimitReached: boolean;
  earlyAccessReserved: boolean;
};

function formatTime(value: string) {
  return new Intl.DateTimeFormat("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "short",
  }).format(new Date(value));
}

async function copyText(value: string) {
  await navigator.clipboard.writeText(value);
}

function RevealTitle({ text }: { text: string }) {
  const words = text.split(" ");
  return (
    <h1 className="display studio-title">
      {words.map((word, index) => (
        <span key={`${word}-${index}`}>
          <span className="word-mask">
            <motion.span
              initial={{ y: "115%" }}
              animate={{ y: "0%" }}
              transition={{ ...springs.scene, delay: 0.06 + index * 0.045 }}
            >
              {word}
            </motion.span>
          </span>
          {index < words.length - 1 ? " " : null}
        </span>
      ))}
    </h1>
  );
}

function RevealChars({
  value,
  className,
}: {
  value: string;
  className?: string;
}) {
  return (
    <span className={className} aria-label={value}>
      {value.split("").map((char, index) => (
        <motion.span
          key={`${value}-${index}`}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...springs.snappy, delay: Math.min(index * 0.012, 0.42) }}
        >
          {char}
        </motion.span>
      ))}
    </span>
  );
}

export function BoiteApp() {
  const [user, setUser] = useState<AuthUser | null | undefined>(undefined);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [paymentsEnabled, setPaymentsEnabled] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [state, setState] = useState<AppState | null>(null);
  const [selectedMailboxId, setSelectedMailboxId] = useState<string | null>(null);
  const [selectedMessage, setSelectedMessage] = useState<MessageDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState<"adresses" | "messages" | "pro">(
    "pro",
  );
  const [plan, setPlan] = useState<"pro-mensuel" | "pro-annuel">("pro-mensuel");
  const [paying, setPaying] = useState(false);
  const [payMessage, setPayMessage] = useState<string | null>(null);
  const [freshIds, setFreshIds] = useState<string[]>([]);
  const previousMessagesUsed = useRef<number | null>(null);
  const knownMessageIds = useRef<Set<string>>(new Set());

  const showToast = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(null), 2200);
  };

  const refresh = useCallback(
    async (mailboxId?: string | null, sync = true) => {
      const id = mailboxId ?? selectedMailboxId;
      const params = new URLSearchParams();
      if (id) params.set("mailboxId", id);
      if (sync) params.set("sync", "1");
      setSyncing(sync);
      try {
        const response = await fetch(`/api/state?${params.toString()}`, {
          cache: "no-store",
        });
        const data = (await response.json()) as AppState & { error?: string };
        if (response.status === 401) {
          setUser(null);
          setState(null);
          return;
        }
        if (!response.ok) throw new Error(data.error || "Actualisation impossible");
        const incoming = data.messages
          .filter((message) => !knownMessageIds.current.has(message.id))
          .map((message) => message.id);
        if (knownMessageIds.current.size > 0 && incoming.length > 0) {
          setFreshIds(incoming);
          window.setTimeout(() => setFreshIds([]), 1600);
        }
        data.messages.forEach((message) => knownMessageIds.current.add(message.id));
        setState(data);
        setError(null);
        const used = data.quotas.messagesUsed;
        if (previousMessagesUsed.current !== null && used > previousMessagesUsed.current) {
          const remaining = Math.max(0, data.quotas.messagesLimit - used);
          showToast(
            remaining > 0
              ? `Nouveau message. Il vous reste ${remaining} message${remaining > 1 ? "s" : ""}.`
              : "Nouveau message. Quota gratuit atteint.",
          );
        }
        previousMessagesUsed.current = used;
        if (!id && data.mailboxes[0]) setSelectedMailboxId(data.mailboxes[0].id);
        if (data.messageLimitReached || data.lockedCount > 0) {
          setUpgradeReason("messages");
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Une erreur est survenue");
      } finally {
        setLoading(false);
        setSyncing(false);
      }
    },
    [selectedMailboxId],
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const connexion = params.get("connexion");
    const paiement = params.get("paiement");
    if (connexion === "google-indisponible") {
      setAuthNotice(
        "La connexion Google n'est pas encore configurée. Utilisez votre e-mail pour le moment.",
      );
    } else if (connexion === "google-refuse") {
      setAuthNotice("La connexion Google a été refusée. Réessayez ou utilisez votre e-mail.");
    } else if (connexion === "compte-desactive") {
      setAuthNotice("Ce compte est désactivé.");
    }
    if (paiement === "ok") showToast("Paiement reçu. Votre offre Pro est active.");
    if (paiement === "attente") showToast("Paiement en cours de confirmation.");
    if (paiement === "erreur") setError("Le paiement n'a pas pu être confirmé.");
    if (connexion || paiement) {
      window.history.replaceState({}, "", "/");
    }

    void fetch("/api/auth/me", { cache: "no-store" })
      .then(async (response) => {
        const data = (await response.json()) as {
          user?: AuthUser | null;
          google?: boolean;
          payments?: boolean;
        };
        setGoogleEnabled(Boolean(data.google));
        setPaymentsEnabled(Boolean(data.payments));
        setUser(data.user ?? null);
        if (!data.user) setLoading(false);
      })
      .catch(() => {
        setUser(null);
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    if (!user) return;
    void refresh(null, true);
  }, [refresh, user]);

  useEffect(() => {
    if (!state?.mailboxes.length) return;
    const timer = window.setInterval(() => {
      void refresh(selectedMailboxId, true);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [refresh, selectedMailboxId, state?.mailboxes.length]);

  const activeMailbox = useMemo(
    () => state?.mailboxes.find((box) => box.id === selectedMailboxId) ?? state?.mailboxes[0],
    [selectedMailboxId, state],
  );

  const generate = async () => {
    if (state?.mailboxLimitReached) {
      setUpgradeReason("adresses");
      setUpgradeOpen(true);
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const response = await fetch("/api/mailboxes", { method: "POST" });
      const data = (await response.json()) as {
        error?: string;
        upgrade?: boolean;
        mailbox?: Mailbox;
        state?: AppState;
      };
      if (!response.ok) {
        if (data.upgrade) {
          setUpgradeReason("adresses");
          setUpgradeOpen(true);
        }
        throw new Error(data.error || "Création impossible");
      }
      if (data.mailbox) setSelectedMailboxId(data.mailbox.id);
      if (data.state) {
        setState(data.state);
        previousMessagesUsed.current = data.state.quotas.messagesUsed;
        knownMessageIds.current = new Set(data.state.messages.map((message) => message.id));
      }
      setSelectedMessage(null);
      showToast("Adresse temporaire créée");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Création impossible");
    } finally {
      setCreating(false);
    }
  };

  const openMessage = async (id: string) => {
    const response = await fetch(`/api/messages/${id}`, { cache: "no-store" });
    const data = (await response.json()) as { message?: MessageDetail; error?: string };
    if (!response.ok || !data.message) {
      setError(data.error || "Lecture impossible");
      return;
    }
    setSelectedMessage(data.message);
    setState((current) =>
      current
        ? {
            ...current,
            messages: current.messages.map((item) =>
              item.id === id ? { ...item, seen: true } : item,
            ),
          }
        : current,
    );
  };

  const pay = async () => {
    setPaying(true);
    setPayMessage(null);
    try {
      const response = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan }),
      });
      const data = (await response.json()) as { error?: string; url?: string };
      if (!response.ok || !data.url) throw new Error(data.error || "Paiement impossible");
      window.location.href = data.url;
    } catch (err) {
      setPayMessage(err instanceof Error ? err.message : "Paiement impossible");
      setPaying(false);
    }
  };

  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setState(null);
    setSelectedMailboxId(null);
    setSelectedMessage(null);
  };

  const quotas = state?.quotas;
  const isAdmin = user?.role === "admin";
  const isBeta = user?.role === "beta" || state?.access === "beta";
  const isPro = !isBeta && (state?.plan === "pro" || user?.plan === "pro");
  const mailboxLimit = quotas?.mailboxesLimit ?? (isBeta ? 8 : 3);
  const mailboxQuotaWarn = !isPro && (quotas?.mailboxesUsed ?? 0) >= mailboxLimit;
  const messagesRemaining = Math.max(
    0,
    (quotas?.messagesLimit ?? 10) - (quotas?.messagesUsed ?? 0),
  );
  const messageQuotaWarn = !isPro && messagesRemaining <= 2;
  const messageLimit = quotas?.messagesLimit ?? 10;
  const selectedPlan = PRO_PLANS[plan];

  if (user === undefined) {
    return (
      <MotionConfig reducedMotion="user">
        <div className="app-shell">
          <div className="empty">Préparation de votre espace…</div>
        </div>
      </MotionConfig>
    );
  }

  if (!user) {
    return (
      <MotionConfig reducedMotion="user">
        <AuthScreen
          googleEnabled={googleEnabled}
          notice={authNotice}
          onAuthenticated={(next) => {
            setUser(next);
            setLoading(true);
          }}
        />
      </MotionConfig>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="app-shell">
        <motion.div
          className="paper-light"
          aria-hidden="true"
          animate={{ x: [0, -24, 12, 0], y: [0, 18, -10, 0] }}
          transition={{ duration: 18, repeat: Infinity, ease: "easeInOut" }}
        />
        <header className="topbar">
          <div className="brand">
            <div className="brand-mark">Bé</div>
            <div>
              <strong>Boîte Éphémère</strong>
              <small>Atelier d&apos;adresses temporaires</small>
            </div>
          </div>
          <div className="quota-row">
            <span className={`chip ${mailboxQuotaWarn ? "warn" : ""}`}>
              <strong>
                {quotas?.mailboxesUsed ?? 0} / {quotas?.mailboxesLimit ?? 3}
              </strong>{" "}
              adresses
            </span>
            <motion.span
              key={isPro ? "pro" : messagesRemaining}
              className={`chip chip-live ${messageQuotaWarn ? "warn" : ""}`}
              initial={{ scale: 0.92, opacity: 0.4 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={springs.snappy}
            >
              {isPro ? (
                <>
                  <strong>Pro</strong> actif
                </>
              ) : (
                <>
                  <strong>{messagesRemaining}</strong> message{messagesRemaining > 1 ? "s" : ""} restant
                  {messagesRemaining > 1 ? "s" : ""}
                </>
              )}
            </motion.span>
            {isAdmin ? (
              <Link className="btn btn-ghost" href="/admin">
                Administration
              </Link>
            ) : null}
            <button className="btn btn-ghost" onClick={() => void logout()}>
              Déconnexion
            </button>
          </div>
        </header>

        <div className="stage">
          <motion.aside
            className="studio"
            variants={studioEnter}
            initial="hidden"
            animate="show"
            transition={springs.scene}
          >
            {isBeta ? (
              <div className="beta-banner">
                Mode bêta. Espace simple pour générer une adresse, regarder arriver les
                messages et copier les codes.
              </div>
            ) : null}
            <p className="eyebrow">
              {isBeta ? "Espace de test" : "Boîte de réception instantanée"}
            </p>
            <RevealTitle
              text={
                isBeta
                  ? "Générez une adresse. Regardez la boîte se remplir."
                  : "Une adresse crédible. Une vraie boîte, tout de suite."
              }
            />
            <p className="studio-lead">
              {isBeta
                ? "Ce compte sert aux essais. Créez une adresse, utilisez-la sur un site, puis lisez le message ici. Le quota bêta est un peu plus large pour tester sans bloquer trop tôt."
                : "Générez un e-mail temporaire au format réaliste, recevez les messages en direct et copiez les codes OTP en un clic. Chaque message reçu diminue immédiatement votre quota gratuit."}
            </p>
            <div className="hero-actions">
              <motion.button
                className="btn btn-primary"
                onClick={() => void generate()}
                disabled={creating}
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.98 }}
              >
                {creating ? "Création en cours…" : "Générer une adresse"}
              </motion.button>
              {isBeta || isPro ? null : (
                <motion.button
                  className="btn btn-ghost"
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => {
                    setUpgradeReason("pro");
                    setUpgradeOpen(true);
                  }}
                >
                  Découvrir Pro
                </motion.button>
              )}
            </div>
            {error ? <p className="error-text">{error}</p> : null}

            {activeMailbox ? (
              <div className="address-card">
                <div className="meta">Adresse active</div>
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={activeMailbox.address}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                  >
                    <span className="address-value" aria-label={activeMailbox.address}>
                      <RevealChars value={activeMailbox.address.split("@")[0] ?? activeMailbox.address} />
                      <wbr />
                      <span className="address-domain">
                        @{activeMailbox.address.split("@")[1] ?? ""}
                      </span>
                    </span>
                  </motion.div>
                </AnimatePresence>
                <div className="address-actions">
                  <button
                    className="btn btn-secondary"
                    onClick={() =>
                      void copyText(activeMailbox.address).then(() => showToast("Adresse copiée"))
                    }
                  >
                    Copier l&apos;adresse
                  </button>
                  <button
                    className="btn btn-primary"
                    onClick={() => void generate()}
                    disabled={creating || Boolean(state?.mailboxLimitReached)}
                  >
                    Nouvelle adresse
                  </button>
                </div>
              </div>
            ) : null}

            <div
              className={`quota-board ${messageQuotaWarn ? "warn" : ""}`}
              aria-live="polite"
            >
              <p className="eyebrow">{isPro ? "Offre Pro" : isBeta ? "Quota bêta" : "Quota gratuit"}</p>
              <div className="quota-board-main">
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.strong
                    key={isPro ? "pro" : messagesRemaining}
                    className="quota-number display"
                    initial={{ y: 18, opacity: 0, scale: 0.86 }}
                    animate={{ y: 0, opacity: 1, scale: 1 }}
                    exit={{ y: -16, opacity: 0, scale: 0.9 }}
                    transition={springs.soft}
                  >
                    {isPro ? "∞" : messagesRemaining}
                  </motion.strong>
                </AnimatePresence>
                <div>
                  <strong>
                    {isPro
                      ? "messages illimités"
                      : `message${messagesRemaining > 1 ? "s" : ""} restant${messagesRemaining > 1 ? "s" : ""}`}
                  </strong>
                  <p className="meta">
                    {isPro
                      ? "Votre offre Pro est active. Les messages reçus ne réduisent plus le quota gratuit."
                      : isBeta
                        ? `Mode bêta : chaque e-mail reçu retire 1 message. Il en reste ${messagesRemaining} sur ${messageLimit}.`
                        : `Chaque e-mail reçu retire 1 message, tout de suite. Il en reste ${messagesRemaining} sur ${messageLimit}.`}
                  </p>
                </div>
              </div>
              {isPro ? null : (
                <div className="quota-pips" aria-hidden="true">
                  {Array.from({ length: messageLimit }, (_, index) => {
                    const filled = index < messagesRemaining;
                    return (
                      <motion.span
                        key={index}
                        className={`quota-pip ${filled ? "on" : "off"}`}
                        animate={{ scale: filled ? 1 : 0.82, opacity: filled ? 1 : 0.28 }}
                        transition={springs.snappy}
                      />
                    );
                  })}
                </div>
              )}
            </div>

            {state?.mailboxes.length ? (
              <div className="mailbox-switcher">
                {state.mailboxes.map((box) => (
                  <button
                    key={box.id}
                    className={`mailbox-pill ${box.id === activeMailbox?.id ? "active" : ""}`}
                    onClick={() => {
                      setSelectedMailboxId(box.id);
                      setSelectedMessage(null);
                      knownMessageIds.current = new Set();
                      void refresh(box.id, true);
                    }}
                  >
                    {box.address}
                  </button>
                ))}
              </div>
            ) : null}
          </motion.aside>

          <motion.section
            className="atelier-inbox"
            variants={inboxEnter}
            initial="hidden"
            animate="show"
            transition={{ ...springs.scene, delay: 0.08 }}
          >
            {loading ? (
              <div className="empty">Préparation de votre espace…</div>
            ) : !activeMailbox ? (
              <div className="empty">
                Aucune adresse pour le moment. Générez-en une pour recevoir vos premiers
                messages et codes de vérification.
              </div>
            ) : (
              <>
                {state?.mailboxLimitReached ? (
                  <div className="notice">
                    {isBeta
                      ? `Limite bêta atteinte : ${mailboxLimit} adresses temporaires.`
                      : "Limite gratuite atteinte : 3 adresses temporaires. Vous pouvez encore recevoir des messages sur celles-ci jusqu'à 10 messages au total."}{" "}
                    {isBeta ? null : (
                      <button
                        className="btn btn-pro"
                        onClick={() => {
                          setUpgradeReason("adresses");
                          setUpgradeOpen(true);
                        }}
                      >
                        Passer à Pro
                      </button>
                    )}
                  </div>
                ) : null}

                {state?.messageLimitReached || (state?.lockedCount ?? 0) > 0 ? (
                  <div className="paywall">
                    <strong>
                      {isBeta ? "Quota bêta de messages atteint." : "Quota gratuit de messages atteint."}
                    </strong>
                    <p>
                      Il vous reste {Math.max(0, (state?.quotas.messagesLimit ?? 10) - (state?.quotas.messagesUsed ?? 10))} message
                      {(state?.quotas.messagesLimit ?? 10) - (state?.quotas.messagesUsed ?? 10) > 1 ? "s" : ""}.
                      Les {state?.quotas.messagesLimit ?? 10} messages sont partagés entre vos adresses.
                      {(state?.lockedCount ?? 0) > 0
                        ? ` ${state?.lockedCount} nouveau${(state?.lockedCount ?? 0) > 1 ? "x" : ""} message${(state?.lockedCount ?? 0) > 1 ? "s" : ""} attend${(state?.lockedCount ?? 0) > 1 ? "ent" : ""} d&apos;être débloqué${(state?.lockedCount ?? 0) > 1 ? "s" : ""}.`
                        : " Les prochains messages restent verrouillés."}{" "}
                      {isBeta
                        ? "Demandez à l'administrateur de réinitialiser ce compte de test."
                        : "Passez à Pro pour des messages illimités."}
                    </p>
                    {isBeta ? null : (
                    <button
                      className="btn btn-pro"
                      onClick={() => {
                        setUpgradeReason("messages");
                        setUpgradeOpen(true);
                      }}
                    >
                      Débloquer avec Pro
                    </button>
                    )}
                  </div>
                ) : null}

                <div className="live-row">
                  <span>
                    <span className="pulse" />
                    {syncing ? "Actualisation en cours…" : "Actualisation automatique"}
                  </span>
                  <button className="btn btn-ghost" onClick={() => void refresh(activeMailbox.id, true)}>
                    Actualiser
                  </button>
                </div>

                <div className="split">
                  <div className="inbox-list">
                    {state?.messages.length ? (
                      <AnimatePresence initial={false}>
                        {state.messages.map((message) => (
                          <motion.button
                            key={message.id}
                            layout
                            variants={mailArrive}
                            initial="hidden"
                            animate="show"
                            exit="exit"
                            transition={springs.soft}
                            className={`inbox-item ${selectedMessage?.id === message.id ? "active" : ""} ${message.seen ? "" : "unread"} ${freshIds.includes(message.id) ? "fresh" : ""}`}
                            onClick={() => void openMessage(message.id)}
                          >
                            <div className="meta">
                              {message.fromName || message.fromAddress} · {formatTime(message.receivedAt)}
                            </div>
                            <strong>{message.subject}</strong>
                            <div className="meta">{message.intro}</div>
                            {message.otpCode ? (
                              <div className="meta">Code détecté : {message.otpCode}</div>
                            ) : null}
                          </motion.button>
                        ))}
                      </AnimatePresence>
                    ) : (
                      <div className="empty">
                        En attente du premier message. Utilisez cette adresse sur un site, le
                        code arrivera ici.
                      </div>
                    )}
                  </div>

                  <div className="reader">
                    <AnimatePresence mode="wait" initial={false}>
                      {selectedMessage ? (
                        <motion.div
                          key={selectedMessage.id}
                          initial={{ opacity: 0, y: 12 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={springs.soft}
                        >
                          <button
                            className="btn btn-ghost"
                            onClick={() => setSelectedMessage(null)}
                            style={{ marginBottom: 12 }}
                          >
                            Retour à la liste
                          </button>
                          <div className="meta">
                            De {selectedMessage.fromName || selectedMessage.fromAddress}
                          </div>
                          <h2 className="display" style={{ margin: "6px 0 12px" }}>
                            {selectedMessage.subject}
                          </h2>
                          {selectedMessage.otpCode ? (
                            <div className="otp-banner">
                              <div>
                                <div className="meta">Code de vérification détecté</div>
                                <RevealChars value={selectedMessage.otpCode} className="otp-code" />
                              </div>
                              <button
                                className="btn btn-primary"
                                onClick={() =>
                                  void copyText(selectedMessage.otpCode || "").then(() =>
                                    showToast("Code OTP copié"),
                                  )
                                }
                              >
                                Copier le code
                              </button>
                            </div>
                          ) : null}
                          {selectedMessage.htmlBody ? (
                            <iframe
                              title="Contenu du message"
                              sandbox=""
                              srcDoc={`<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:Georgia,serif;color:#2c2118;line-height:1.5;padding:8px;background:#fffaf3;} a{color:#8f3b28;}</style></head><body>${selectedMessage.htmlBody}</body></html>`}
                            />
                          ) : (
                            <pre style={{ whiteSpace: "pre-wrap", fontFamily: "inherit" }}>
                              {selectedMessage.textBody}
                            </pre>
                          )}
                        </motion.div>
                      ) : (
                        <motion.div
                          key="reader-empty"
                          className="empty"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                        >
                          Sélectionnez un message pour le lire. Les codes OTP sont mis en avant
                          dès qu&apos;ils sont détectés.
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </div>
              </>
            )}
          </motion.section>
        </div>

        {isBeta ? null : (
        <section className="pricing" id="tarifs">
          <article className="price-card">
            <h3 className="display">Gratuit</h3>
            <p className="meta">Pour tester un service sans exposer votre vraie adresse.</p>
            <ul>
              <li>3 adresses temporaires</li>
              <li>10 messages reçus partagés</li>
              <li>Détection des codes OTP</li>
              <li>Actualisation automatique</li>
            </ul>
          </article>
          <article className="price-card featured">
            <h3 className="display">Pro</h3>
            <p className="meta">4,90 € / mois · 3 200 FCFA — Mobile Money ou carte.</p>
            <ul>
              <li>Adresses illimitées</li>
              <li>Messages illimités</li>
              <li>Conservation prolongée</li>
              <li>Domaines personnalisés</li>
            </ul>
            {isPro ? null : (
            <div style={{ marginTop: 14 }}>
              <button
                className="btn btn-pro"
                onClick={() => {
                  setUpgradeReason("pro");
                  setUpgradeOpen(true);
                }}
              >
                Passer à Pro
              </button>
            </div>
            )}
          </article>
        </section>
        )}

        <footer className="footer">
          Connecté en tant que {user.email}. Les quotas sont appliqués côté serveur
          et restent liés à votre compte. N&apos;utilisez pas une adresse temporaire pour un
          compte sensible ou durable. La réception actuelle s&apos;appuie sur l&apos;API
          publique{" "}
          <a href="https://mail.tm" target="_blank" rel="noopener noreferrer">
            mail.tm
          </a>
          , avec{" "}
          <a href="https://www.guerrillamail.com" target="_blank" rel="noopener noreferrer">
            Guerrilla Mail
          </a>{" "}
          en secours si aucun domaine mail.tm n&apos;est disponible.
          {isBeta
            ? " Ce compte bêta sert uniquement aux essais."
            : " Le paiement Pro passe par FedaPay : Mobile Money MTN, Moov, Celtiis, ou carte."}
        </footer>

        <AnimatePresence>
          {upgradeOpen ? (
            <motion.div
              className="modal-backdrop"
              onClick={() => setUpgradeOpen(false)}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <motion.div
                className="modal"
                onClick={(event) => event.stopPropagation()}
                initial={{ opacity: 0, y: 28, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 18, scale: 0.98 }}
                transition={springs.soft}
              >
                <div className="modal-body">
                  <h2 className="display" style={{ marginTop: 0 }}>
                    Passer à Pro
                  </h2>
                  <p>
                    {upgradeReason === "adresses"
                      ? "Vous avez déjà créé vos 3 adresses temporaires gratuites."
                      : upgradeReason === "messages"
                        ? "Vous avez atteint les 10 messages reçus inclus dans l'offre gratuite."
                        : "Pro débloque les adresses et messages illimités, une conservation plus longue et des domaines personnalisés."}
                  </p>
                  <div className="pricing">
                    <article className="price-card">
                      <strong>Gratuit</strong>
                      <ul>
                        <li>3 adresses temporaires</li>
                        <li>10 messages reçus partagés</li>
                        <li>Détection des codes OTP</li>
                      </ul>
                    </article>
                    <article className="price-card featured">
                      <strong>Pro</strong>
                      <ul>
                        <li>Adresses illimitées</li>
                        <li>Messages illimités</li>
                        <li>Conservation prolongée</li>
                        <li>Domaines personnalisés</li>
                      </ul>
                    </article>
                  </div>
                  {isPro ? (
                    <p>Votre offre Pro est déjà active.</p>
                  ) : (
                    <>
                      <label className="field">
                        Formule
                        <select
                          value={plan}
                          onChange={(event) =>
                            setPlan(event.target.value as "pro-mensuel" | "pro-annuel")
                          }
                        >
                          <option value="pro-mensuel">
                            Pro mensuel — 4,90 € / mois · {formatXof(PRO_PLANS["pro-mensuel"].amountXof)}
                          </option>
                          <option value="pro-annuel">
                            Pro annuel — 39 € / an · {formatXof(PRO_PLANS["pro-annuel"].amountXof)}
                          </option>
                        </select>
                      </label>
                      <p className="meta">
                        Paiement simple par Mobile Money ou carte, via FedaPay. Montant :{" "}
                        {selectedPlan.euro} ({formatXof(selectedPlan.amountXof)}).
                      </p>
                      {payMessage ? <p className="error-text">{payMessage}</p> : null}
                      {!paymentsEnabled && !payMessage ? (
                        <p className="meta">
                          Le paiement sera actif dès que la clé FedaPay sera ajoutée.
                        </p>
                      ) : null}
                    </>
                  )}
                </div>
                <div className="modal-actions">
                  {!isPro ? (
                    <p className="meta modal-note">
                      Vous serez redirigé vers la page de paiement sécurisée. Aucun montant
                      n&apos;est débité avant votre confirmation.
                    </p>
                  ) : null}
                  <button className="btn btn-ghost" onClick={() => setUpgradeOpen(false)}>
                    Fermer
                  </button>
                  {!isPro ? (
                    <button className="btn btn-pro" onClick={() => void pay()} disabled={paying}>
                      {paying ? "Redirection…" : "Payer Pro"}
                    </button>
                  ) : null}
                </div>
              </motion.div>
            </motion.div>
          ) : null}
        </AnimatePresence>

        <AnimatePresence>
          {toast ? (
            <motion.div
              className="toast"
              variants={toastMotion}
              initial="hidden"
              animate="show"
              exit="exit"
              transition={springs.snappy}
            >
              {toast}
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
