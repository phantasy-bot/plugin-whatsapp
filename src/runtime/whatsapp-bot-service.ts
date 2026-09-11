import {
  createPlatformConversationBridge,
  createPluginModuleLogger,
  importEsmModule,
  notifyGroupChatObserve,
  type PlatformConversationBridgeInboundEvent,
  type ServerEnv,
} from "@phantasy/agent/plugin-runtime";
import type { Adapter } from "chat";

import type { WhatsAppConfig } from "../whatsapp-integration";
import {
  buildWhatsAppGatewayThreadId,
  normalizeWhatsAppId,
  parseLinkBindToken,
} from "./whatsapp-thread-helpers";

const logger = createPluginModuleLogger("WhatsAppBotService");

type WhatsAppBridge = ReturnType<typeof createPlatformConversationBridge>;

type GroupChatModule = typeof import("@/household/lib/group-chat");

async function loadGroupChat(): Promise<GroupChatModule | null> {
  try {
    return await import("@/household/lib/group-chat");
  } catch (error) {
    logger.warn("Group chat module unavailable", {
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

export class WhatsAppBotService {
  private bridge: WhatsAppBridge | null = null;
  private connected = false;

  constructor(
    private readonly env: ServerEnv,
    private readonly config: WhatsAppConfig,
  ) {}

  async start(): Promise<void> {
    if (this.connected) return;
    const bridge = this.getBridge();
    await bridge.initialize();
    this.connected = true;
    logger.info("WhatsApp messaging bridge initialized");
  }

  async stop(): Promise<void> {
    if (this.bridge) {
      await this.bridge.shutdown();
      this.bridge = null;
    }
    this.connected = false;
    logger.info("WhatsApp messaging bridge stopped");
  }

  getStatus(): { connected: boolean } {
    return { connected: this.connected };
  }

  async handleWebhook(request: Request): Promise<Response> {
    return this.getBridge().handleWebhook(request);
  }

  async sendMessage(
    userWaId: string,
    content: string,
    options: { gatewayThreadId?: string; sessionId?: string } = {},
  ): Promise<{ success: boolean; messageId?: string; error?: string }> {
    const bridge = this.getBridge();
    await bridge.initialize();
    const adapter = bridge.getAdapter();
    const threadId = adapter.encodeThreadId({
      phoneNumberId: this.config.phoneNumberId,
      userWaId,
    });

    return bridge.sendMessage({
      channelUserId: userWaId,
      content,
      gatewayMetadata: {
        phoneNumberId: this.config.phoneNumberId,
        userWaId,
      },
      gatewayThreadId:
        options.gatewayThreadId ||
        buildWhatsAppGatewayThreadId(this.config.phoneNumberId, userWaId),
      sessionId: options.sessionId,
      threadId,
    });
  }

  private getBridge(): WhatsAppBridge {
    if (this.bridge) {
      return this.bridge;
    }

    this.bridge = createPlatformConversationBridge({
      adapterKey: "whatsapp",
      env: this.env,
      platform: "whatsapp",
      registerDirectHandler: true,
      registerMentionHandler: true,
      registerMessageHandler:
        this.config.enableAutoReply && !this.config.enableMentionOnly,
      registerSubscribedHandler: this.config.enablePassiveIngest,
      replyDelayMs: Math.max(0, this.config.replyDelay) * 1000,
      stateKeyPrefix: "phantasy-chat-sdk:whatsapp",
      userName: this.config.userName || "maid-whatsapp",
      createAdapter: async () => {
        const { createWhatsAppAdapter } = await importEsmModule<{
          createWhatsAppAdapter: (config: Record<string, unknown>) => unknown;
        }>("@chat-adapter/whatsapp");

        return createWhatsAppAdapter({
          accessToken: this.config.accessToken,
          phoneNumberId: this.config.phoneNumberId,
          appSecret: this.config.appSecret,
          verifyToken: this.config.verifyToken,
          userName: this.config.userName || "maid-whatsapp",
        }) as Adapter;
      },
      normalizeInboundMessage: (event) => this.normalizeInboundMessage(event),
      onObserveMessage: async (event, normalized) => {
        const decoded = event.adapter.decodeThreadId(event.thread.id) as {
          phoneNumberId?: string;
          userWaId?: string;
        };
        const phoneNumberId =
          normalizeWhatsAppId(decoded.phoneNumberId) || this.config.phoneNumberId;
        const userWaId =
          normalizeWhatsAppId(decoded.userWaId) || normalized.channelId || "";
        const gatewayThreadId =
          normalized.gatewayThreadId ||
          buildWhatsAppGatewayThreadId(phoneNumberId, userWaId);
        await notifyGroupChatObserve({
          platform: "whatsapp",
          channelKey: gatewayThreadId,
          channelId: userWaId,
          authorId: normalized.userId,
          authorName: normalized.username,
          text: normalized.content,
          mentionedBot: event.reason === "mention",
          reason: event.reason,
          gatewayThreadId,
          metadata: normalized.metadata,
        });
      },
    });

    return this.bridge;
  }

  private async normalizeInboundMessage(event: PlatformConversationBridgeInboundEvent) {
    const authorId = normalizeWhatsAppId(event.message.author.userId);
    const authorName =
      normalizeWhatsAppId(event.message.author.userName) ||
      normalizeWhatsAppId(event.message.author.fullName) ||
      authorId;

    if (!authorId || !authorName) {
      return null;
    }

    const decoded = event.adapter.decodeThreadId(event.thread.id) as {
      phoneNumberId?: string;
      userWaId?: string;
    };
    const phoneNumberId =
      normalizeWhatsAppId(decoded.phoneNumberId) || this.config.phoneNumberId;
    const userWaId = normalizeWhatsAppId(decoded.userWaId) || authorId;
    const gatewayThreadId = buildWhatsAppGatewayThreadId(phoneNumberId, userWaId);

    const rawText = String(event.message.text || "").trim();
    if (!rawText) {
      return null;
    }

    const linkToken = parseLinkBindToken(rawText);
    let immediateResponseText: string | undefined;
    let metadata: Record<string, unknown> | undefined;

    if (linkToken) {
      const groupChat = await loadGroupChat();
      if (groupChat) {
        const bind = await groupChat.tryAutoBindFromLinkToken({
          platform: "whatsapp",
          channelKey: gatewayThreadId,
          authorId,
          authorName,
          token: linkToken,
          label: `WhatsApp ${authorName}`,
        });
        if (bind.bound && bind.confirmation) {
          immediateResponseText = bind.confirmation;
        } else if (!bind.bound) {
          immediateResponseText =
            "I couldn't link this chat — try Add MAID from your Account page again.";
        }
      }
      return {
        autoSubscribe: true,
        channelId: userWaId,
        channelUserId: authorId,
        content: rawText,
        gatewayMetadata: { phoneNumberId, userWaId },
        gatewayThreadId,
        immediateResponseText,
        skipAgentProcessing: true,
        source: "whatsapp:chat",
        threadId: event.thread.id,
        userId: authorId,
        username: authorName,
      };
    }

    if (event.reason === "direct" || event.reason === "mention") {
      const groupChat = await loadGroupChat();
      if (groupChat) {
        const prepared = await groupChat.prepareGroupChatMention({
          platform: "whatsapp",
          channelKey: gatewayThreadId,
          authorId,
          authorName,
          text: rawText,
          label: `WhatsApp ${authorName}`,
        });
        metadata = prepared.metadata;
        if (prepared.bindConfirmation) {
          immediateResponseText = prepared.bindConfirmation;
        }
      }
    }

    if (
      event.reason !== "direct" &&
      event.reason !== "mention" &&
      !this.config.enableAutoReply
    ) {
      if (this.config.enablePassiveIngest && event.reason === "subscribed") {
        return {
          autoSubscribe: true,
          channelId: userWaId,
          channelUserId: authorId,
          content: rawText,
          gatewayMetadata: { phoneNumberId, userWaId },
          gatewayThreadId,
          skipAgentProcessing: true,
          source: "whatsapp:chat",
          threadId: event.thread.id,
          userId: authorId,
          username: authorName,
        };
      }
      return null;
    }

    return {
      autoSubscribe: event.reason === "direct" || event.reason === "mention",
      channelId: userWaId,
      channelUserId: authorId,
      content: rawText,
      gatewayMetadata: { phoneNumberId, userWaId },
      gatewayThreadId,
      immediateResponseText,
      metadata,
      source: "whatsapp:chat",
      threadId: event.thread.id,
      userId: authorId,
      username: authorName,
    };
  }
}
