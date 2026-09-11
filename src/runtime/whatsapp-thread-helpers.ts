export function buildWhatsAppGatewayThreadId(
  phoneNumberId: string,
  userWaId: string,
): string {
  return `whatsapp:${phoneNumberId}:${userWaId}`;
}

export function normalizeWhatsAppId(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim().length > 0) {
    return value.trim();
  }
  return undefined;
}

const LINK_TOKEN_RE = /^LINK\s+(\S+)/i;

export function parseLinkBindToken(text: string): string | null {
  const match = text.trim().match(LINK_TOKEN_RE);
  return match?.[1] || null;
}
