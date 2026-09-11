import {
  BasePlugin,
  type PlatformCapability,
  type PluginConfig,
  type PluginTool,
} from "@phantasy/agent/plugins";
import {
  createPluginModuleLogger,
  getPluginRuntimeEnv,
  type ServerEnv,
} from "@phantasy/agent/plugin-runtime";
type AgentConfig = Parameters<BasePlugin["onInit"]>[0];

import { handleWhatsAppPluginEndpoint } from "./whatsapp-plugin-endpoints";
import { WhatsAppIntegration, type WhatsAppConfig } from "./whatsapp-integration";
import { WhatsAppBotService } from "./runtime/whatsapp-bot-service";
import { buildWhatsAppRuntimeConfig } from "./runtime/whatsapp-plugin-config";

const log = createPluginModuleLogger("WhatsAppPlugin");

type WhatsAppPluginConfig = PluginConfig & Partial<WhatsAppConfig>;

export class WhatsAppPlugin extends BasePlugin implements PlatformCapability {
  name = "whatsapp";
  version = "0.1.0";
  description = "WhatsApp Business Cloud messaging integration for Phantasy companions.";

  protected displayName = "WhatsApp";
  protected category = "messaging";
  protected tags = ["whatsapp", "messaging", "meta", "business"];
  protected permissions = ["internet"];
  protected workspace = "business" as const;
  protected extensionKind = "integration" as const;
  protected isPlatform = true;
  protected platformFeatures = {
    messaging: true,
    autonomous: false,
  } as const;
  protected adminSurface = {
    tabId: "whatsapp",
    label: "WhatsApp",
    section: "business",
    workspace: "business",
    kind: "generic",
    keywords: ["whatsapp", "messaging", "meta", "business"],
    dashboardIcon: "whatsapp",
  } as const;
  protected configSchema = {
    type: "object",
    properties: {
      enabled: { type: "boolean", default: true, title: "Enabled" },
      autoStart: {
        type: "boolean",
        default: false,
        title: "Auto-start",
        description:
          "Start the WhatsApp bridge automatically when this integration is enabled.",
      },
      accessToken: { type: "string", title: "Access token", format: "password" },
      phoneNumberId: { type: "string", title: "Phone number ID" },
      appSecret: { type: "string", title: "App secret", format: "password" },
      verifyToken: { type: "string", title: "Webhook verify token" },
      businessPhone: {
        type: "string",
        title: "Business phone (E.164)",
        description: "Used for wa.me one-click install links.",
      },
      userName: { type: "string", title: "Bot username" },
      enableAutoReply: { type: "boolean", default: false, title: "Enable auto-reply" },
      enableMentionOnly: {
        type: "boolean",
        default: true,
        title: "Mention-only in groups",
      },
      enablePassiveIngest: {
        type: "boolean",
        default: true,
        title: "Passive group thread ingest",
      },
      replyDelay: { type: "number", default: 0, title: "Reply delay (seconds)" },
    },
  };

  private botService: WhatsAppBotService | null = null;
  private lastActivity?: Date;

  getTools(): PluginTool[] {
    return [];
  }

  override async onInit(
    _agentConfig: AgentConfig,
    config?: WhatsAppPluginConfig,
  ): Promise<void> {
    await super.onInit(_agentConfig, config);
    const runtimeConfig = await this.buildRuntimeConfig();
    if (runtimeConfig) {
      await this.createIntegration().saveConfig(runtimeConfig);
    }

    if (this.isEnabled() && runtimeConfig?.autoStart && !this.botService) {
      const result = await this.startBot();
      if (!result.success) {
        log.warn("WhatsApp auto-start failed", { message: result.message });
      }
    }
  }

  async startBot(): Promise<{ success: boolean; message?: string }> {
    const runtimeConfig = await this.buildRuntimeConfig();
    if (!runtimeConfig) {
      return {
        success: false,
        message:
          "Set WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID before starting WhatsApp.",
      };
    }

    const integration = this.createIntegration();
    const nextConfig = {
      ...runtimeConfig,
      connected: true,
    };
    await integration.saveConfig(nextConfig);

    if (this.botService) {
      await this.botService.stop();
    }

    this.botService = new WhatsAppBotService(this.getRuntimeEnv(), nextConfig);
    await this.botService.start();
    this.lastActivity = new Date();

    return {
      success: true,
      message: "Connected to WhatsApp Business Cloud",
    };
  }

  async stopBot(): Promise<{ success: boolean; message?: string }> {
    if (this.botService) {
      await this.botService.stop();
      this.botService = null;
    }

    const runtimeConfig = await this.buildRuntimeConfig();
    if (runtimeConfig) {
      await this.createIntegration().saveConfig({
        ...runtimeConfig,
        connected: false,
      });
    }

    return {
      success: true,
      message: "WhatsApp integration stopped",
    };
  }

  async getBotStatus(): Promise<{
    connected: boolean;
    streaming?: boolean;
    autonomousPosting?: boolean;
    lastActivity?: Date;
    error?: string;
    summary?: string;
    recommendedActions?: string[];
  }> {
    const runtimeConfig = await this.buildRuntimeConfig();
    if (!runtimeConfig) {
      return {
        connected: false,
        streaming: false,
        autonomousPosting: false,
        lastActivity: this.lastActivity,
        error: "WhatsApp credentials are not configured",
        summary: "Needs Meta credentials",
        recommendedActions: [
          "Add WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID in Vault or env.",
          "Set WHATSAPP_BUSINESS_PHONE for wa.me install links.",
          "Point Meta webhook at /admin/api/plugins/whatsapp/webhook.",
        ],
      };
    }

    if (this.botService) {
      const status = this.botService.getStatus();
      return {
        connected: status.connected,
        streaming: false,
        autonomousPosting: false,
        lastActivity: this.lastActivity,
        summary: status.connected ? "WhatsApp bridge running" : "WhatsApp bridge stopped",
        recommendedActions: status.connected
          ? undefined
          : ["Start the WhatsApp integration from admin."],
      };
    }

    return {
      connected: Boolean(runtimeConfig.connected),
      streaming: false,
      autonomousPosting: false,
      lastActivity: this.lastActivity,
      summary: runtimeConfig.connected ? "Configured" : "Configured but not running",
      recommendedActions: ["Start the WhatsApp integration from admin."],
    };
  }

  async sendMessage(params: {
    content: string;
    channelId?: string;
  }): Promise<{ success: boolean; messageId?: string; error?: string }> {
    const userWaId = params.channelId;
    if (!userWaId) {
      return { success: false, error: "WhatsApp recipient is required" };
    }
    if (!this.botService) {
      return { success: false, error: "WhatsApp integration is not running" };
    }
    const result = await this.botService.sendMessage(userWaId, params.content);
    if (result.success) {
      this.lastActivity = new Date();
    }
    return {
      success: result.success,
      messageId: result.messageId,
      error: result.error,
    };
  }

  getBotService(): WhatsAppBotService | null {
    return this.botService;
  }

  resolveWebhookUrl(config: WhatsAppConfig | null): string | undefined {
    if (!config) return undefined;
    return this.createIntegration().resolveWebhookUrl(config);
  }

  async buildRuntimeConfig(
    overrides?: Partial<WhatsAppConfig>,
  ): Promise<WhatsAppConfig | null> {
    const integration = this.createIntegration();
    const stored = await integration.getConfig();
    const snapshot = (this.config || {}) as Partial<WhatsAppConfig>;
    return buildWhatsAppRuntimeConfig({
      overrides,
      snapshot,
      stored,
    });
  }

  async handleCustomEndpoint(request: Request, path: string): Promise<Response | null> {
    try {
      return await handleWhatsAppPluginEndpoint(this, request, path);
    } catch (error) {
      log.error("WhatsApp plugin endpoint failed", {
        path,
        error: error instanceof Error ? error.message : String(error),
      });
      return new Response(
        JSON.stringify({ success: false, error: "WhatsApp request failed" }),
        {
          status: 500,
          headers: { "Content-Type": "application/json" },
        },
      );
    }
  }

  private createIntegration(): WhatsAppIntegration {
    return new WhatsAppIntegration(this.getRuntimeEnv());
  }

  private getRuntimeEnv(): ServerEnv {
    return getPluginRuntimeEnv();
  }
}

export default WhatsAppPlugin;
