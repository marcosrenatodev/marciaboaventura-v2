import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";

function createTestServer(): McpServer {
  const server = new McpServer({
    name: "marcia-escritorio-mcp-teste",
    version: "0.1.0",
  }, {
    instructions: "Servidor local de teste. A única ferramenta verifica a conexão e não acessa dados do escritório.",
  });

  server.registerTool(
    "test_connection",
    {
      title: "Testar conexão",
      description: "Confirma que o plugin Márcia Escritório alcança o servidor MCP de teste. Não lê nem altera dados.",
      inputSchema: z.object({}),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async () => ({
      content: [{
        type: "text",
        text: "Conexão MCP funcionando. Este servidor de teste não acessa clientes, processos, agenda, documentos ou financeiro.",
      }],
    }),
  );

  return server;
}

export const mcpTestHandler = createMcpHandler(createTestServer, {
  route: "/mcp-test",
  corsOptions: false,
  legacy: "stateless",
  allowedHostnames: ["localhost", "127.0.0.1"],
});
