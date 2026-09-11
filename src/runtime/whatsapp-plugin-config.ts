import type { WhatsAppConfig } from "../whatsapp-integration";
import {
  readBoolean,
  readNumber,
  readOptionalString,
  readRequiredString,
} from "./config-helpers";

export function buildWhatsAppRuntimeConfig(input: {
  overrides?: Partial<WhatsAppConfig>;
  snapshot: Partial<WhatsAppConfig>;
  stored: WhatsAppConfig | null;
}): WhatsAppConfig | null {
  const { overrides, snapshot, stored } = input;
  const runtimeConfig: WhatsAppConfig = {
    accessToken: readRequiredString(
      overrides?.accessToken,
      snapshot.accessToken,
      stored?.accessToken,
      process.env.WHATSAPP_ACCESS_TOKEN,
    ),
    phoneNumberId: readRequiredString(
      overrides?.phoneNumberId,
      snapshot.phoneNumberId,
      stored?.phoneNumberId,
      process.env.WHATSAPP_PHONE_NUMBER_ID,
    ),
    appSecret: readOptionalString(
      overrides?.appSecret,
      snapshot.appSecret,
      stored?.appSecret,
      process.env.WHATSAPP_APP_SECRET,
    ),
    verifyToken: readOptionalString(
      overrides?.verifyToken,
      snapshot.verifyToken,
      stored?.verifyToken,
      process.env.WHATSAPP_VERIFY_TOKEN,
    ),
    userName: readOptionalString(
      overrides?.userName,
      snapshot.userName,
      stored?.userName,
      process.env.WHATSAPP_BOT_USERNAME,
    ),
    businessPhone: readOptionalString(
      overrides?.businessPhone,
      snapshot.businessPhone,
      stored?.businessPhone,
      process.env.WHATSAPP_BUSINESS_PHONE,
    ),
    enableAutoReply:
      typeof overrides?.enableAutoReply === "boolean"
        ? overrides.enableAutoReply
        : typeof snapshot.enableAutoReply === "boolean"
          ? snapshot.enableAutoReply
          : typeof stored?.enableAutoReply === "boolean"
            ? stored.enableAutoReply
            : false,
    enableMentionOnly:
      typeof overrides?.enableMentionOnly === "boolean"
        ? overrides.enableMentionOnly
        : typeof snapshot.enableMentionOnly === "boolean"
          ? snapshot.enableMentionOnly
          : typeof stored?.enableMentionOnly === "boolean"
            ? stored.enableMentionOnly
            : true,
    enablePassiveIngest:
      typeof overrides?.enablePassiveIngest === "boolean"
        ? overrides.enablePassiveIngest
        : typeof snapshot.enablePassiveIngest === "boolean"
          ? snapshot.enablePassiveIngest
          : typeof stored?.enablePassiveIngest === "boolean"
            ? stored.enablePassiveIngest
            : true,
    replyDelay: readNumber(
      overrides?.replyDelay,
      snapshot.replyDelay,
      stored?.replyDelay,
      0,
    ),
    autoStart: readBoolean(overrides?.autoStart, snapshot.autoStart, stored?.autoStart),
    connected: stored?.connected,
  };

  if (!runtimeConfig.accessToken || !runtimeConfig.phoneNumberId) {
    return null;
  }

  return runtimeConfig;
}
