import type { MockRequest, Message, ToolDef } from "#types/request.js";
import {
  buildMockRequest,
  type RequestMeta,
} from "#formats/request-helpers.js";
import { OpenAIRequestSchema, type OpenAIRequest } from "./schema.js";

function extractContent(
  content: OpenAIRequest["messages"][number]["content"],
): string {
  if (content == null) return "";
  if (typeof content === "string") return content;
  return content
    .filter((p) => p.type === "text" && p.text !== undefined)
    .map((p) => p.text!)
    .join("\n");
}

function normaliseRole(
  role: OpenAIRequest["messages"][number]["role"],
): Message["role"] {
  switch (role) {
    case undefined:
    case "user":
      return "user";
    case "developer":
    case "system":
      return "system";
    case "function":
    case "tool":
      return "tool";
    case "assistant":
      return "assistant";
    default: {
      const _exhaustive: never = role;
      return _exhaustive;
    }
  }
}

function parseMessages(req: OpenAIRequest): readonly Message[] {
  return req.messages.map((m) => ({
    role: normaliseRole(m.role),
    content: extractContent(m.content),
    ...(m.tool_call_id !== undefined && { toolCallId: m.tool_call_id }),
  }));
}

function parseTools(req: OpenAIRequest): readonly ToolDef[] | undefined {
  if (!req.tools) return undefined;
  return req.tools.map((t) =>
    "function" in t
      ? {
          name: t.function.name,
          description: t.function.description,
          parameters: t.function.parameters,
        }
      : // Custom tools (GPT-5 family) take grammar-constrained text rather than
        // JSON-Schema parameters. Keep the name and description for matching.
        { name: t.custom.name, description: t.custom.description },
  );
}

export function parseRequest(body: unknown, meta?: RequestMeta): MockRequest {
  const req = OpenAIRequestSchema.parse(body);
  return buildMockRequest(
    "openai",
    req,
    parseMessages(req),
    parseTools(req),
    // Chat completions has no server tools in its `tools` array, just function
    // and custom tools. Built-ins live in separate fields like web_search_options.
    [],
    "gpt-5.4",
    body,
    meta,
  );
}
