import chalk from "chalk";

import { readConfig, saveConfig } from "./config.js";
import { formatCost, getCurrency } from "./currency.js";

export type BudgetStatus = {
  dailyLimit: number | null;
  monthlyLimit: number | null;
  todayCost: number;
  monthCost: number;
  dailyPct: number | null;
  monthlyPct: number | null;
  dailyOver: boolean;
  monthlyOver: boolean;
};

export async function getBudgetStatus(
  todayCost: number,
  monthCost: number,
): Promise<BudgetStatus> {
  const config = await readConfig();
  const daily = config.budget?.daily ?? null;
  const monthly = config.budget?.monthly ?? null;

  const dailyPct = daily != null ? todayCost / daily : null;
  const monthlyPct = monthly != null ? monthCost / monthly : null;

  return {
    dailyLimit: daily,
    monthlyLimit: monthly,
    todayCost,
    monthCost,
    dailyPct,
    monthlyPct,
    dailyOver: dailyPct != null && dailyPct >= 1,
    monthlyOver: monthlyPct != null && monthlyPct >= 1,
  };
}

function bar(pct: number, width = 20): string {
  const filled = Math.min(Math.round(pct * width), width);
  const empty = width - filled;
  const color = pct >= 1 ? chalk.red : pct >= 0.8 ? chalk.yellow : chalk.green;
  return color("[" + "#".repeat(filled) + "-".repeat(empty) + "]");
}

export function renderBudgetStatus(status: BudgetStatus): string {
  const { code } = getCurrency();
  const lines: string[] = [""];

  if (status.dailyLimit == null && status.monthlyLimit == null) {
    lines.push("  No budget limits set.");
    lines.push("");
    lines.push(`  Set one with:  codeburn budget set-daily <amount>`);
    lines.push(`                 codeburn budget set-monthly <amount>`);
    lines.push("");
    return lines.join("\n");
  }

  if (status.dailyLimit != null && status.dailyPct != null) {
    const pctLabel = `${Math.round(status.dailyPct * 100)}%`;
    const over = status.dailyOver ? chalk.red(" OVER LIMIT") : "";
    lines.push(
      `  ${chalk.bold("Daily")}    ${bar(status.dailyPct)}  ${chalk.yellowBright(formatCost(status.todayCost))} / ${formatCost(status.dailyLimit)} ${code}  ${pctLabel}${over}`,
    );
  }

  if (status.monthlyLimit != null && status.monthlyPct != null) {
    const pctLabel = `${Math.round(status.monthlyPct * 100)}%`;
    const over = status.monthlyOver ? chalk.red(" OVER LIMIT") : "";
    lines.push(
      `  ${chalk.bold("Monthly")}  ${bar(status.monthlyPct)}  ${chalk.yellowBright(formatCost(status.monthCost))} / ${formatCost(status.monthlyLimit)} ${code}  ${pctLabel}${over}`,
    );
  }

  lines.push("");
  return lines.join("\n");
}

export async function setDailyBudget(amount: number): Promise<void> {
  const config = await readConfig();
  config.budget = { ...config.budget, daily: amount };
  await saveConfig(config);
}

export async function setMonthlyBudget(amount: number): Promise<void> {
  const config = await readConfig();
  config.budget = { ...config.budget, monthly: amount };
  await saveConfig(config);
}

export async function resetBudget(): Promise<void> {
  const config = await readConfig();
  delete config.budget;
  await saveConfig(config);
}
