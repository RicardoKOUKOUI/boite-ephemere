"use client";

import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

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
type AppState = {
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

export function BoiteApp() {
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
  const [plan, setPlan] = useState("pro-mensuel");
  const [email, setEmail] = useState("");
  const [reserving, setReserving] = useState(false);
  const [reserveMessage, setReserveMessage] = useState<string | null>(null);
  const previousMessagesUsed = useRef<number | null>(null);

  const showToast = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(null), 1800);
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
        if (!response.ok) throw new Error(data.error || "Actualisation impossible");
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
    void refresh(null, true);
  }, [refresh]);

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

  const reserve = async () => {
    setReserving(true);
    setReserveMessage(null);
    try {
      const response = await fetch("/api/early-access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, plan }),
      });
      const data = (await response.json()) as {
        error?: string;
        message?: string;
        state?: AppState;
      };
      if (!response.ok) throw new Error(data.error || "Réservation impossible");
      setReserveMessage(data.message ?? "Réservation enregistrée.");
      if (data.state) setState(data.state);
    } catch (err) {
      setReserveMessage(err instanceof Error ? err.message : "Réservation impossible");
    } finally {
      setReserving(false);
    }
  };

  const quotas = state?.quotas;
  const mailboxQuotaWarn = (quotas?.mailboxesUsed ?? 0) >= 3;
  const messagesRemaining = Math.max(
    0,
    (quotas?.messagesLimit ?? 10) - (quotas?.messagesUsed ?? 0),
  );
  const messageQuotaWarn = messagesRemaining <= 2;
  const messageLimit = quotas?.messagesLimit ?? 10;

  return (
    <MotionConfig reducedMotion="user">
    <div className="app-shell">
      <div className="aurora" aria-hidden="true" />
      <motion.div
        className="orb orb-a"
        aria-hidden="true"
        animate={{ x: [0, 36, -12, 0], y: [0, 22, 8, 0] }}
        transition={{ duration: 16, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.div
        className="orb orb-b"
        aria-hidden="true"
        animate={{ x: [0, -28, 16, 0], y: [0, -18, 14, 0] }}
        transition={{ duration: 19, repeat: Infinity, ease: "easeInOut" }}
      />
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">Bé</div>
          <div>
            <strong>Boîte Éphémère</strong>
            <small>E-mail temporaire réel, en français</small>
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
            key={messagesRemaining}
            className={`chip chip-live ${messageQuotaWarn ? "warn" : ""}`}
            initial={{ scale: 0.92, opacity: 0.4 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: "spring", bounce: 0.28, visualDuration: 0.35 }}
          >
            <strong>{messagesRemaining}</strong> message{messagesRemaining > 1 ? "s" : ""} restant
            {messagesRemaining > 1 ? "s" : ""}
          </motion.span>
        </div>
      </header>

      <motion.section
        className="hero"
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: "spring", bounce: 0.18, visualDuration: 0.55 }}
      >
        <p className="eyebrow">Boîte de réception instantanée</p>
        <h1 className="display">Une adresse crédible. Une vraie boîte, tout de suite.</h1>
        <p>
          Générez un e-mail temporaire au format réaliste, recevez les messages en direct
          et copiez les codes OTP en un clic. Chaque message reçu diminue immédiatement
          votre quota gratuit.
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
        </div>
        {error ? <p className="error-text">{error}</p> : null}
      </motion.section>

      <motion.section
        className={`quota-board ${messageQuotaWarn ? "warn" : ""}`}
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.05, type: "spring", bounce: 0.16, visualDuration: 0.5 }}
        aria-live="polite"
      >
        <div>
          <p className="eyebrow">Quota gratuit</p>
          <div className="quota-board-main">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.strong
                key={messagesRemaining}
                className="quota-number display"
                initial={{ y: 18, opacity: 0, scale: 0.86 }}
                animate={{ y: 0, opacity: 1, scale: 1 }}
                exit={{ y: -16, opacity: 0, scale: 0.9 }}
                transition={{ type: "spring", bounce: 0.28, visualDuration: 0.38 }}
              >
                {messagesRemaining}
              </motion.strong>
            </AnimatePresence>
            <div>
              <strong>
                message{messagesRemaining > 1 ? "s" : ""} restant
                {messagesRemaining > 1 ? "s" : ""}
              </strong>
              <p className="meta">
                Chaque e-mail reçu retire 1 message, tout de suite. Il en reste{" "}
                {messagesRemaining} sur {messageLimit}.
              </p>
            </div>
          </div>
        </div>
        <div className="quota-pips" aria-hidden="true">
          {Array.from({ length: messageLimit }, (_, index) => {
            const filled = index < messagesRemaining;
            return (
              <motion.span
                key={index}
                className={`quota-pip ${filled ? "on" : "off"}`}
                animate={{ scale: filled ? 1 : 0.82, opacity: filled ? 1 : 0.28 }}
                transition={{ type: "spring", bounce: 0.2, visualDuration: 0.32 }}
              />
            );
          })}
        </div>
      </motion.section>

      <motion.section
        className="workspace"
        initial={{ opacity: 0, y: 22 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.08, type: "spring", bounce: 0.16, visualDuration: 0.55 }}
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
            <div className="address-bar">
              <div>
                <div className="meta">Adresse active</div>
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={activeMailbox.address}
                    className="address-value"
                    initial={{ opacity: 0, y: 10, filter: "blur(6px)" }}
                    animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                    exit={{ opacity: 0, y: -8, filter: "blur(6px)" }}
                    transition={{ type: "spring", bounce: 0.12, visualDuration: 0.4 }}
                  >
                    {activeMailbox.address}
                  </motion.div>
                </AnimatePresence>
              </div>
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

            <div className="mailbox-switcher">
              {state?.mailboxes.map((box) => (
                <button
                  key={box.id}
                  className={`mailbox-pill ${box.id === activeMailbox.id ? "active" : ""}`}
                  onClick={() => {
                    setSelectedMailboxId(box.id);
                    setSelectedMessage(null);
                    void refresh(box.id, true);
                  }}
                >
                  {box.address}
                </button>
              ))}
            </div>

            {state?.mailboxLimitReached ? (
              <div className="notice">
                Limite gratuite atteinte : 3 adresses temporaires. Vous pouvez encore
                recevoir des messages sur celles-ci jusqu&apos;à 10 messages au total.{" "}
                <button
                  className="btn btn-pro"
                  onClick={() => {
                    setUpgradeReason("adresses");
                    setUpgradeOpen(true);
                  }}
                >
                  Passer à Pro
                </button>
              </div>
            ) : null}

            {state?.messageLimitReached || (state?.lockedCount ?? 0) > 0 ? (
              <div className="paywall">
                <strong>Quota gratuit de messages atteint.</strong>
                <p>
                  Il vous reste {Math.max(0, (state?.quotas.messagesLimit ?? 10) - (state?.quotas.messagesUsed ?? 10))} message
                  {(state?.quotas.messagesLimit ?? 10) - (state?.quotas.messagesUsed ?? 10) > 1 ? "s" : ""}.
                  Les 10 messages gratuits sont partagés entre vos adresses.
                  {(state?.lockedCount ?? 0) > 0
                    ? ` ${state?.lockedCount} nouveau${(state?.lockedCount ?? 0) > 1 ? "x" : ""} message${(state?.lockedCount ?? 0) > 1 ? "s" : ""} attend${(state?.lockedCount ?? 0) > 1 ? "ent" : ""} d&apos;être débloqué${(state?.lockedCount ?? 0) > 1 ? "s" : ""}.`
                    : " Les prochains messages restent verrouillés sur l'offre gratuite."}{" "}
                  Passez à Pro pour des messages illimités.
                </p>
                <button
                  className="btn btn-pro"
                  onClick={() => {
                    setUpgradeReason("messages");
                    setUpgradeOpen(true);
                  }}
                >
                  Débloquer avec Pro
                </button>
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
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      className={`inbox-item ${selectedMessage?.id === message.id ? "active" : ""} ${message.seen ? "" : "unread"}`}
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
                {selectedMessage ? (
                  <>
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
                          <div className="otp-code">{selectedMessage.otpCode}</div>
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
                        srcDoc={`<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:sans-serif;color:#14201b;line-height:1.5;padding:8px;background:#fff;} a{color:#0f6b52;}</style></head><body>${selectedMessage.htmlBody}</body></html>`}
                      />
                    ) : (
                      <pre style={{ whiteSpace: "pre-wrap", fontFamily: "inherit" }}>
                        {selectedMessage.textBody}
                      </pre>
                    )}
                  </>
                ) : (
                  <div className="empty">
                    Sélectionnez un message pour le lire. Les codes OTP sont mis en avant
                    dès qu&apos;ils sont détectés.
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </motion.section>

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
          <p className="meta">4,90 € / mois — paiement bientôt disponible.</p>
          <ul>
            <li>Adresses illimitées</li>
            <li>Messages illimités</li>
            <li>Conservation prolongée</li>
            <li>Domaines personnalisés</li>
          </ul>
          <div style={{ marginTop: 14 }}>
            <button
              className="btn btn-pro"
              onClick={() => {
                setUpgradeReason("pro");
                setUpgradeOpen(true);
              }}
            >
              Réserver l&apos;accès Pro
            </button>
          </div>
        </article>
      </section>

      <footer className="footer">
        Les quotas gratuits sont appliqués côté serveur et restent liés à ce navigateur.
        N&apos;utilisez pas une adresse temporaire pour un compte sensible ou durable. La
        réception actuelle s&apos;appuie sur l&apos;API publique{" "}
        <a href="https://mail.tm" target="_blank" rel="noopener noreferrer">
          mail.tm
        </a>
        , avec{" "}
        <a href="https://www.guerrillamail.com" target="_blank" rel="noopener noreferrer">
          Guerrilla Mail
        </a>{" "}
        en secours si aucun domaine mail.tm n&apos;est disponible. Le paiement Pro (carte ou Mobile Money) sera branché plus tard : vous pouvez
        seulement réserver un accès anticipé, sans saisir de carte.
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
            transition={{ type: "spring", bounce: 0.18, visualDuration: 0.4 }}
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
            {reserveMessage ? (
              <p>{reserveMessage}</p>
            ) : state?.earlyAccessReserved ? (
              <p>Votre accès anticipé est déjà réservé. Nous vous écrirons à l&apos;ouverture des paiements.</p>
            ) : (
              <>
                <label className="field">
                  Formule
                  <select value={plan} onChange={(event) => setPlan(event.target.value)}>
                    <option value="pro-mensuel">Pro mensuel — 4,90 € / mois</option>
                    <option value="pro-annuel">Pro annuel — 39 € / an</option>
                  </select>
                </label>
                <label className="field">
                  Votre e-mail pour être prévenu
                  <input
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="vous@exemple.fr"
                  />
                </label>
                <p className="meta">
                  Aucun numéro de carte n&apos;est demandé. Cette étape enregistre seulement
                  votre réservation.
                </p>
              </>
            )}
            </div>
            <div className="modal-actions">
              <button className="btn btn-ghost" onClick={() => setUpgradeOpen(false)}>
                Fermer
              </button>
              {!reserveMessage && !state?.earlyAccessReserved ? (
                <button className="btn btn-pro" onClick={() => void reserve()} disabled={reserving}>
                  {reserving ? "Enregistrement…" : "Réserver mon accès Pro"}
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
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
          >
            {toast}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
    </MotionConfig>
  );
}
