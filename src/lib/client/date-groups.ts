import type { ConversationDetail, ConversationSummary } from "@/types/chat";

export interface ConversationGroup {
  label: string;
  items: ConversationSummary[];
}

export function groupConversationsByDate(
  conversations: ConversationSummary[],
): ConversationGroup[] {
  const pinned: ConversationSummary[] = [];
  const today: ConversationSummary[] = [];
  const yesterday: ConversationSummary[] = [];
  const last7Days: ConversationSummary[] = [];
  const last30Days: ConversationSummary[] = [];
  const older: ConversationSummary[] = [];

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const oneDay = 24 * 60 * 60 * 1000;

  for (const conv of conversations) {
    if (conv.isPinned) {
      pinned.push(conv);
      continue;
    }

    const updatedMs = new Date(conv.updatedAt).getTime();
    if (updatedMs >= startOfToday) {
      today.push(conv);
    } else if (updatedMs >= startOfToday - oneDay) {
      yesterday.push(conv);
    } else if (updatedMs >= startOfToday - 7 * oneDay) {
      last7Days.push(conv);
    } else if (updatedMs >= startOfToday - 30 * oneDay) {
      last30Days.push(conv);
    } else {
      older.push(conv);
    }
  }

  const groups: ConversationGroup[] = [
    { label: "Pinned", items: pinned },
    { label: "Today", items: today },
    { label: "Yesterday", items: yesterday },
    { label: "Previous 7 Days", items: last7Days },
    { label: "Previous 30 Days", items: last30Days },
    { label: "Older", items: older },
  ];

  return groups.filter((g) => g.items.length > 0);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatTimeShort(iso: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

export function buildConversationMarkdown(conversation: ConversationDetail): string {
  const lines: string[] = [
    `# ${conversation.title}`,
    "",
    `- **Model:** ${conversation.provider} / ${conversation.model}`,
    `- **Exported:** ${new Date().toISOString()}`,
    "",
    "---",
    "",
  ];

  for (const msg of conversation.messages) {
    const roleLabel = msg.role === "user" ? "You" : `Aether (${msg.model || "AI"})`;
    lines.push(`## ${roleLabel}`);
    lines.push("");
    if (msg.attachments.length > 0) {
      lines.push(
        `> Attachments: ${msg.attachments.map((a) => `${a.fileName} (${formatBytes(a.sizeBytes)})`).join(", ")}`,
      );
      lines.push("");
    }
    if (msg.thinkingSummary) {
      lines.push("<details><summary>Reasoning Summary</summary>");
      lines.push("");
      lines.push(msg.thinkingSummary);
      lines.push("");
      lines.push("</details>");
      lines.push("");
    }
    lines.push(msg.content || "_No response content_");
    lines.push("");
    lines.push("---");
    lines.push("");
  }

  return lines.join("\n");
}

export function triggerFileDownload(
  filename: string,
  content: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
