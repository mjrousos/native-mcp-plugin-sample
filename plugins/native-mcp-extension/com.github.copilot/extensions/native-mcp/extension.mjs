// Copilot runs this extension with its own JavaScript runtime, so users do not
// need Node.js installed. It selects the native MCP server for the current OS
// and CPU architecture and registers it with the session. This plugin has no
// mcp.json; compare with plugins/native-mcp-node-launcher for that approach.
import { accessSync, constants } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { joinSession } from "@microsoft/copilot-sdk/extension";

// This file is three directories below the installed plugin root. Resolving
// from its URL keeps the binary path independent of the user's project.
const pluginRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

// These identifiers describe Copilot's extension process, not necessarily the
// physical machine (for example, an x64 process may run under Rosetta).
const binaries = {
  "win32-x64": ["win32-x64", "server.exe"],
  "darwin-arm64": ["darwin-arm64", "server"],
  "darwin-x64": ["darwin-x64", "server"],
};
const platform = `${process.platform}-${process.arch}`;
const binary = binaries[platform];
if (!binary) {
  throw new Error(`Unsupported platform: ${platform}`);
}

const serverPath = join(pluginRoot, "bin", ...binary);
try {
  accessSync(serverPath, constants.X_OK);
} catch (error) {
  const detail = error instanceof Error ? error.message : String(error);
  throw new Error(
    `Native MCP server binary is missing or not executable: ${serverPath} (${detail})`,
    { cause: error },
  );
}

// Register the MCP server with Copilot using the selected platform-specific
// absolute binary path; do not spawn it here. Copilot starts the server when
// needed and manages its MCP stdio connection and process lifecycle.
await joinSession({
  mcp: {
    servers: {
      "native-platform-extension": {
        type: "stdio",
        command: serverPath,
        tools: ["*"],
      },
    },
  },
});
