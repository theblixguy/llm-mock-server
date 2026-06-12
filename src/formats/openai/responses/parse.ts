import type { MockRequest, Message, ToolDef } from "#types/request.js";
import {
  buildMockRequest,
  type RequestMeta,
} from "#formats/request-helpers.js";
import {
  ResponsesRequestSchema,
  FunctionToolSchema,
  InputMessageSchema,
  FunctionCallInputSchema,
  FunctionCallOutputSchema,
  type ResponsesRequest,
} from "./schema.js";

function extractInputContent(
  content: string | Record<string, unknown>[],
): string {
  if (typeof content === "string") return content;
  return content
    .filter((b) => b["type"] === "input_text" || b["type"] === "text")
    .map((b) => String(b["text"] ?? ""))
    .join("\n");
}

function parseInput(req: ResponsesRequest): readonly Message[] {
  const instructions: Message[] = req.instructions
    ? [{ role: "system", content: req.instructions }]
    : [];

  if (req.input === undefined) return instructions;

  if (typeof req.input === "string") {
    return [...instructions, { role: "user", content: req.input }];
  }

  const messages = req.input.flatMap((item): Message[] => {
    const output = FunctionCallOutputSchema.safeParse(item);
    if (output.success) {
      return [
        {
          role: "tool",
          content: output.data.output,
          toolCallId: output.data.call_id,
        },
      ];
    }
    const call = FunctionCallInputSchema.safeParse(item);
    if (call.success) {
      return [
        {
          role: "tool",
          content: call.data.arguments,
          toolCallId: call.data.call_id,
        },
      ];
    }
    const message = InputMessageSchema.safeParse(item);
    if (message.success) {
      return [
        {
          role:
            message.data.role === "developer" ? "system" : message.data.role,
          content: extractInputContent(message.data.content),
        },
      ];
    }
    return [];
  });

  return [...instructions, ...messages];
}

function parseTools(req: ResponsesRequest): readonly ToolDef[] | undefined {
  if (!req.tools) return undefined;
  return req.tools.flatMap((t) => {
    const tool = FunctionToolSchema.safeParse(t);
    return tool.success
      ? [
          {
            name: tool.data.name,
            description: tool.data.description,
            parameters: tool.data.parameters,
          },
        ]
      : [];
  });
}

function parseServerToolTypes(req: ResponsesRequest): readonly string[] {
  if (!req.tools) return [];
  return req.tools.flatMap((t) => {
    const type = t["type"];
    return typeof type === "string" && type !== "function" ? [type] : [];
  });
}

export function parseRequest(body: unknown, meta?: RequestMeta): MockRequest {
  const req = ResponsesRequestSchema.parse(body);
  return buildMockRequest(
    "responses",
    req,
    parseInput(req),
    parseTools(req),
    parseServerToolTypes(req),
    "codex-mini",
    body,
    meta,
  );
}
