export const PRO_PLANS = {
  "pro-mensuel": {
    id: "pro-mensuel",
    label: "Pro mensuel",
    euro: "4,90 €",
    period: "mois",
    amountXof: 3200,
    days: 30,
  },
  "pro-annuel": {
    id: "pro-annuel",
    label: "Pro annuel",
    euro: "39 €",
    period: "an",
    amountXof: 25600,
    days: 365,
  },
} as const;

export type ProPlanId = keyof typeof PRO_PLANS;

export function isProPlanId(value: string): value is ProPlanId {
  return value === "pro-mensuel" || value === "pro-annuel";
}

export function formatXof(amount: number): string {
  return `${new Intl.NumberFormat("fr-FR").format(amount)} FCFA`;
}
