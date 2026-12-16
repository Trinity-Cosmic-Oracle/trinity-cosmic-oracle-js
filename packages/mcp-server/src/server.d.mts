export declare const VERSION: string;
export declare const FACTS: Readonly<Record<string, unknown>>;
export declare const SNIPPET: string;
export declare const SNIPPET_FAST_LANE: string;
export interface McpTool { name: string; description: string; inputSchema: object; annotations?: object }
export declare const TOOLS: readonly McpTool[];
/** Handle one JSON-RPC 2.0 message. Returns null for notifications. */
export declare function handle(message: unknown): Promise<object | null>;
/** Serve MCP over newline-delimited stdio. */
export declare function serveStdio(input?: NodeJS.ReadableStream, output?: NodeJS.WritableStream): void;
