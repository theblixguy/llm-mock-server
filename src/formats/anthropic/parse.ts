import type { MockRequest, Message, ToolDef } from "#types/request.js";
import {
  buildMockRequest,
  type RequestMeta,
} from "#formats/request-helpers.js";
import {
  AnthropicRequestSchema,
  ToolDefinitionSchema,
  ServerToolSchema,
  type AnthropicRequest,
} from "./schema.js";

function extractSystem(system: AnthropicRequest["system"]): Message[] {
  if (system == null) return [];
  if (typeof system === "string")
    return system ? [{ role: "system", content: system }] : [];
  const text = system.map((b) => b.text).join("\n");
  return text ? [{ role: "system", content: text }] : [];
}

function extractContent(
  content: AnthropicRequest["messages"][number]["content"],
): {
  content: string;
  toolCallId?: string | undefined;
} {
  if (typeof content === "string") return { content };
  const text = content
    .filter((b): b is { type: "text"; text: string } => b.type === "text")
    .map((b) => b.text)
    .join("\n");
  const toolResult = content.find(
    (b): b is { type: "tool_result"; tool_use_id: string } =>
      b.type === "tool_result",
  );
  const toolCallId = toolResult?.tool_use_id;
  return { content: text, toolCallId };
}

function parseMessages(req: AnthropicRequest): readonly Message[] {
  const system = extractSystem(req.system);
  const conversation = req.messages.map((m) => {
    const extracted = extractContent(m.content);
    return {
      role: m.role,
      content: extracted.content,
      ...(extracted.toolCallId !== undefined && {
        toolCallId: extracted.toolCallId,
      }),
    };
  });
  return [...system, ...conversation];
}

function parseTools(req: AnthropicRequest): readonly ToolDef[] | undefined {
  if (!req.tools) return undefined;
  return req.tools.flatMap((t) => {
    // Keep user-defined tools (those with an input_schema). Drop Anthropic
    // server tools like web_search or bash, which are built-in capabilities
    // keyed by a versioned `type` rather than a user-authored tool.
    const tool = ToolDefinitionSchema.safeParse(t);
    return tool.success
      ? [
          {
            name: tool.data.name,
            description: tool.data.description,
            parameters: tool.data.input_schema,
          },
        ]
      : [];
  });
}

function parseServerToolTypes(req: AnthropicRequest): readonly string[] {
  if (!req.tools) return [];
  return req.tools.flatMap((t) => {
    const server = ServerToolSchema.safeParse(t);
    return server.success ? [server.data.type] : [];
  });
}

export function parseRequest(body: unknown, meta?: RequestMeta): MockRequest {
  const req = AnthropicRequestSchema.parse(body);
  return buildMockRequest(
    "anthropic",
    req,
    parseMessages(req),
    parseTools(req),
    parseServerToolTypes(req),
    "claude-sonnet-4-6",
    body,
    meta,
  );
}
