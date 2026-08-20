import { getRuntimeEnv } from "@/db/runtime";

export const runtime = "edge";

export function GET() {
  const candidate = getRuntimeEnv().REALTIME_GATEWAY_URL?.trim() ?? "";
  const signingSecret = getRuntimeEnv().REALTIME_SIGNING_SECRET?.trim() ?? "";
  const enabled = /^wss:\/\//i.test(candidate) && signingSecret.length >= 32;
  return Response.json({
    enabled,
    transport: "websocket",
    modelFamily: "Demucs streaming",
    bufferSeconds: 4,
    reason: enabled ? null : "即時 AI GPU 與安全簽章服務尚未綁定；裝置與分頁音訊仍可先測試。",
  });
}
