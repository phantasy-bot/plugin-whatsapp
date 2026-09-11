import {
  createPluginModuleLogger,
  kvService,
  type ServerEnv,
} from "@phantasy/agent/plugin-runtime";

import { readBoolean, readOptionalString } from "./runtime/config-helpers";

const logger = createPluginModuleLogger("WhatsAppIntegration");

export interface WhatsAppConfig {
  accessToken: string;
  phoneNumberId: string;
  appSecret?: string;
  verifyToken?: string;
  userName?: string;
  businessPhone?: string;
  enableAutoReply: boolean;
  enableMentionOnly: boolean;
  enablePassiveIngest: boolean;
  replyDelay: number;
  autoStart?: boolean;
  connected?: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function getNestedRecord(value: unknown, key: string): Record<string, unknown> {
  if (!isRecord(value)) return {};
  const next = value[key];
  return isRecord(next) ? next : {};
}

function normalizeWhatsAppConfig(config: Partial<WhatsAppConfig>): WhatsAppConfig {
  return {
    accessToken: readOptionalString(config.accessToken) || "",
    phoneNumberId: readOptionalString(config.phoneNumberId) || "",
    appSecret: readOptionalString(config.appSecret),
    verifyToken: readOptionalString(config.verifyToken),
    userName: readOptionalString(config.userName),
    businessPhone: readOptionalString(config.businessPhone),
    enableAutoReply:
      typeof config.enableAutoReply === "boolean" ? config.enableAutoReply : false,
    enableMentionOnly:
      typeof config.enableMentionOnly === "boolean" ? config.enableMentionOnly : true,
    enablePassiveIngest:
      typeof config.enablePassiveIngest === "boolean" ? config.enablePassiveIngest : true,
    replyDelay: typeof config.replyDelay === "number" ? config.replyDelay : 0,
    autoStart: readBoolean(config.autoStart),
    connected: readBoolean(config.connected),
  };
}

function getWhatsAppIntegrationConfig(
  agent: unknown,
): Partial<WhatsAppConfig> | undefined {
  const integrations = getNestedRecord(agent, "integrations");
  const whatsapp = getNestedRecord(integrations, "whatsapp");
  if (Object.keys(whatsapp).length === 0) return undefined;
  return normalizeWhatsAppConfig(whatsapp as Partial<WhatsAppConfig>);
}

export class WhatsAppIntegration {
  constructor(private readonly env: ServerEnv) {}

  async getConfig(): Promise<WhatsAppConfig | null> {
    try {
      const storedConfig = await kvService.get("integration:whatsapp");
      const config =
        storedConfig && typeof storedConfig === "object"
          ? normalizeWhatsAppConfig(storedConfig as Partial<WhatsAppConfig>)
          : null;
      const agentConfig = await kvService.get("agent:config");
      const snapshot = getWhatsAppIntegrationConfig(agentConfig);
      const runtime = normalizeWhatsAppConfig({
        ...snapshot,
        ...config,
        accessToken:
          config?.accessToken ||
          snapshot?.accessToken ||
          process.env.WHATSAPP_ACCESS_TOKEN,
        phoneNumberId:
          config?.phoneNumberId ||
          snapshot?.phoneNumberId ||
          process.env.WHATSAPP_PHONE_NUMBER_ID,
        appSecret:
          config?.appSecret || snapshot?.appSecret || process.env.WHATSAPP_APP_SECRET,
        verifyToken:
          config?.verifyToken ||
          snapshot?.verifyToken ||
          process.env.WHATSAPP_VERIFY_TOKEN,
        userName:
          config?.userName || snapshot?.userName || process.env.WHATSAPP_BOT_USERNAME,
        businessPhone:
          config?.businessPhone ||
          snapshot?.businessPhone ||
          process.env.WHATSAPP_BUSINESS_PHONE,
      });
      if (!runtime.accessToken || !runtime.phoneNumberId) {
        return null;
      }
      return runtime;
    } catch (error) {
      logger.warn("Failed to load WhatsApp config", {
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }

  async saveConfig(config: WhatsAppConfig): Promise<void> {
    await kvService.set("integration:whatsapp", config);
  }

  resolveWebhookUrl(config: WhatsAppConfig): string | undefined {
    const publicUrl = this.env.PUBLIC_URL?.replace(/\/+$/, "");
    if (!publicUrl) return undefined;
    return `${publicUrl}/admin/api/plugins/whatsapp/webhook`;
  }
}
