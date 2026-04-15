import { readConfig, saveConfig } from "./config.js";
import { formatCost } from "./currency.js";
import type { ProjectSummary } from "./types.js";

type SlackBlock =
  | { type: "header"; text: { type: "plain_text"; text: string } }
  | { type: "section"; text: { type: "mrkdwn"; text: string } }
  | { type: "divider" };

type SlackPayload = {
  blocks: SlackBlock[];
};

function summarise(projects: ProjectSummary[]): {
  cost: number;
  calls: number;
  topProject: string | null;
} {
  const cost = projects.reduce((s, p) => s + p.totalCostUSD, 0);
  const calls = projects.reduce((s, p) => s + p.totalApiCalls, 0);
  const topProject =
    projects.length > 0
      ? projects.sort((a, b) => b.totalCostUSD - a.totalCostUSD)[0].project
      : null;
  return { cost, calls, topProject };
}

function buildPayload(
  todayProjects: ProjectSummary[],
  weekProjects: ProjectSummary[],
  monthProjects: ProjectSummary[],
  dailyLimit: number | null,
  monthlyLimit: number | null,
): SlackPayload {
  const today = summarise(todayProjects);
  const week = summarise(weekProjects);
  const month = summarise(monthProjects);

  const todayOver = dailyLimit != null && today.cost >= dailyLimit;
  const monthOver = monthlyLimit != null && month.cost >= monthlyLimit;

  const todayFlag = todayOver ? " :warning: OVER LIMIT" : "";
  const monthFlag = monthOver ? " :warning: OVER LIMIT" : "";

  const budgetLines: string[] = [];
  if (dailyLimit != null) {
    const pct = Math.round((today.cost / dailyLimit) * 100);
    budgetLines.push(
      `Daily budget: ${formatCost(today.cost)} / ${formatCost(dailyLimit)} (${pct}%)${todayFlag}`,
    );
  }
  if (monthlyLimit != null) {
    const pct = Math.round((month.cost / monthlyLimit) * 100);
    budgetLines.push(
      `Monthly budget: ${formatCost(month.cost)} / ${formatCost(monthlyLimit)} (${pct}%)${monthFlag}`,
    );
  }

  const blocks: SlackBlock[] = [
    {
      type: "header",
      text: { type: "plain_text", text: "CodeBurn Usage Report" },
    },
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text: [
          `*Today*: ${formatCost(today.cost)} — ${today.calls} calls${today.topProject ? ` — top: \`${today.topProject}\`` : ""}`,
          `*7 Days*: ${formatCost(week.cost)} — ${week.calls} calls`,
          `*Month*: ${formatCost(month.cost)} — ${month.calls} calls${monthFlag}`,
        ].join("\n"),
      },
    },
  ];

  if (budgetLines.length > 0) {
    blocks.push({ type: "divider" });
    blocks.push({
      type: "section",
      text: { type: "mrkdwn", text: budgetLines.join("\n") },
    });
  }

  return { blocks };
}

export async function sendNotification(
  todayProjects: ProjectSummary[],
  weekProjects: ProjectSummary[],
  monthProjects: ProjectSummary[],
  dailyLimit: number | null,
  monthlyLimit: number | null,
): Promise<void> {
  const config = await readConfig();
  const webhookUrl = config.slack?.webhookUrl;
  if (!webhookUrl) {
    throw new Error(
      "No Slack webhook configured. Run: codeburn notify setup <webhook-url>",
    );
  }

  const payload = buildPayload(
    todayProjects,
    weekProjects,
    monthProjects,
    dailyLimit,
    monthlyLimit,
  );

  const res = await fetch(webhookUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    throw new Error(`Slack returned HTTP ${res.status}`);
  }
}

export async function setupSlack(webhookUrl: string): Promise<void> {
  const config = await readConfig();
  config.slack = { webhookUrl };
  await saveConfig(config);
}

export async function resetSlack(): Promise<void> {
  const config = await readConfig();
  delete config.slack;
  await saveConfig(config);
}

export async function getSlackWebhook(): Promise<string | null> {
  const config = await readConfig();
  return config.slack?.webhookUrl ?? null;
}
