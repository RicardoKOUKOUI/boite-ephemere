import { randomInt } from "node:crypto";

const FIRST_NAMES = [
  "camille",
  "lea",
  "hugo",
  "ines",
  "lucas",
  "jade",
  "noah",
  "chloe",
  "louis",
  "manon",
  "adam",
  "sarah",
  "nathan",
  "lina",
  "gabriel",
  "emma",
  "jules",
  "alice",
  "raphael",
  "clara",
  "ethan",
  "louise",
  "tom",
  "anna",
];

const LAST_NAMES = [
  "martin",
  "bernard",
  "dubois",
  "thomas",
  "robert",
  "richard",
  "petit",
  "durand",
  "leroy",
  "moreau",
  "simon",
  "laurent",
  "lefebvre",
  "michel",
  "garcia",
  "david",
  "bertrand",
  "roux",
  "vincent",
  "fournier",
];

function pick(values: string[]): string {
  return values[randomInt(values.length)] ?? values[0];
}

export function realisticLocalPart(): string {
  const first = pick(FIRST_NAMES);
  const last = pick(LAST_NAMES);
  const style = randomInt(3);
  if (style === 0) return `${first}.${last}`;
  if (style === 1) return `${first}${last}${randomInt(10, 99)}`;
  return `${first}.${last}${randomInt(10, 99)}`;
}

export function isProviderWelcomeMessage(fromAddress: string, subject: string): boolean {
  const from = fromAddress.toLowerCase();
  const title = subject.toLowerCase();
  return from.includes("guerrillamail.com") && title.includes("welcome to guerrilla mail");
}
