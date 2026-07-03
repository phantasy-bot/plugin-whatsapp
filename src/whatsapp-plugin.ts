import {
  BasePlugin,
  type PlatformCapability,
  type PluginConfig,
  type PluginTool,
} from "@phantasy/agent/plugins";
import { createPluginModuleLogger } from "@phantasy/agent/plugin-runtime";

const log = createPluginModuleLogger("WhatsAppPlugin");

const STUB_MESSAGE =
  "WhatsApp Business Cloud integration is scaffolded but not enabled yet. Configure Meta credentials and wait for the Chat SDK bridge rollout.";

function jsonResponse(body: unknown, status: number = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export class WhatsAppPlugin extends BasePlugin implements PlatformCapability {
  name = "whatsapp";
  version = "0.1.0";
  description =
    "WhatsApp Business Cloud messaging integration for Phantasy companions (coming soon).";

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
      enabled: { type: "boolean", default: false, title: "Enabled" },
      phoneNumberId: { type: "string", title: "Phone number ID" },
      accessToken: { type: "string", title: "Access token", format: "password" },
      appSecret: { type: "string", title: "App secret", format: "password" },
      verifyToken: { type: "string", title: "Webhook verify token" },
    },
  };

  getTools(): PluginTool[] {
    return [];
  }

  async startBot(): Promise<{ success: boolean; message?: string }> {
    return { success: false, message: STUB_MESSAGE };
  }

  async stopBot(): Promise<{ success: boolean; message?: string }> {
    return { success: true, message: "WhatsApp integration is not running" };
  }

  async getBotStatus(): Promise<{
    connected: boolean;
    streaming?: boolean;
    autonomousPosting?: boolean;
    error?: string;
    summary?: string;
    recommendedActions?: string[];
  }> {
    return {
      connected: false,
      streaming: false,
      autonomousPosting: false,
      error: STUB_MESSAGE,
      summary: "Coming soon",
      recommendedActions: [
        "Add WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID, and WHATSAPP_APP_SECRET when the bridge ships.",
        "Webhook target will be /admin/api/plugins/whatsapp/webhook.",
      ],
    };
  }

  async sendMessage(): Promise<{ success: boolean; error?: string }> {
    return { success: false, error: STUB_MESSAGE };
  }

  async handleCustomEndpoint(request: Request, path: string): Promise<Response | null> {
    try {
      if ((path === "/status" || path === "/bot-status") && request.method === "GET") {
        const status = await this.getBotStatus();
        return jsonResponse({
          enabled: this.isEnabled(),
          connected: status.connected,
          comingSoon: true,
          error: status.error,
          summary: status.summary,
          recommendedActions: status.recommendedActions,
        });
      }

      if (
        (path === "/test" || path === "/test-connection") &&
        request.method === "POST"
      ) {
        return jsonResponse(
          {
            success: false,
            comingSoon: true,
            error: STUB_MESSAGE,
          },
          501,
        );
      }

      return null;
    } catch (error) {
      log.error("WhatsApp plugin endpoint failed", {
        path,
        error: error instanceof Error ? error.message : String(error),
      });
      return jsonResponse(
        { success: false, error: "WhatsApp plugin request failed" },
        500,
      );
    }
  }

  async onConfigUpdated(newConfig: PluginConfig): Promise<void> {
    await super.onConfigUpdated(newConfig);
  }
}

export default WhatsAppPlugin;
