export const springs = {
  snappy: { type: "spring" as const, bounce: 0.16, visualDuration: 0.28 },
  soft: { type: "spring" as const, bounce: 0.2, visualDuration: 0.42 },
  scene: { type: "spring" as const, bounce: 0.14, visualDuration: 0.52 },
};

export const studioEnter = {
  hidden: { opacity: 0, x: -28 },
  show: { opacity: 1, x: 0 },
};

export const inboxEnter = {
  hidden: { opacity: 0, x: 28 },
  show: { opacity: 1, x: 0 },
};

export const mailArrive = {
  hidden: { opacity: 0, y: -18, scale: 0.98 },
  show: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: 10 },
};

export const toastMotion = {
  hidden: { opacity: 0, y: 18, scale: 0.96 },
  show: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: 10, scale: 0.98 },
};
