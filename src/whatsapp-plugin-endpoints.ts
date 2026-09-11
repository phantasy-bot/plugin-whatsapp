import type { WhatsAppPlugin } from "./whatsapp-plugin";
import type { PluginConfig } from "@phantasy/agent/plugins";

function jsonResponse(body: unknown, status: number = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function handleWhatsAppPluginEndpoint(
  plugin: WhatsAppPlugin,
  request: Request,
  path: string,
): Promise<Response | null> {
  if ((path === "/status" || path === "/bot-status") && request.method === "GET") {
    const runtimeConfig = await plugin.buildRuntimeConfig();
    const status = await plugin.getBotStatus();
    return jsonResponse({
      enabled: plugin.isEnabled(),
      connected: status.connected,
      error: status.error,
      summary: status.summary,
      lastActivity: status.lastActivity,
      phoneNumberId: runtimeConfig?.phoneNumberId || null,
      businessPhone: runtimeConfig?.businessPhone || null,
      webhookUrl: runtimeConfig ? plugin.resolveWebhookUrl(runtimeConfig) : undefined,
      autoStart: runtimeConfig?.autoStart ?? false,
    });
  }

  if (path === "/webhook") {
    const botService = plugin.getBotService();
    if (!botService) {
      return new Response("WhatsApp integration is not running", { status: 503 });
    }
    return botService.handleWebhook(request);
  }

  if (path === "/start" && request.method === "POST") {
    const body = await request.json().catch(() => ({}));
    if (body && typeof body === "object" && "config" in body) {
      await plugin.updateConfig((body as { config: Partial<PluginConfig> }).config);
    }
    const result = await plugin.startBot();
    return jsonResponse(result, result.success ? 200 : 400);
  }

  if (path === "/stop" && request.method === "POST") {
    const result = await plugin.stopBot();
    return jsonResponse(result, result.success ? 200 : 400);
  }

  if ((path === "/test" || path === "/test-connection") && request.method === "POST") {
    const runtimeConfig = await plugin.buildRuntimeConfig();
    if (!runtimeConfig) {
      return jsonResponse(
        {
          success: false,
          configured: false,
          error: "WhatsApp access token and phone number ID are required",
        },
        400,
      );
    }
    return jsonResponse({
      success: true,
      configured: true,
      phoneNumberId: runtimeConfig.phoneNumberId,
      businessPhone: runtimeConfig.businessPhone || null,
    });
  }

  return null;
}
