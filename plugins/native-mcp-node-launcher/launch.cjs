// Platform-neutral entry point started by this plugin's mcp.json as
// `node ${PLUGIN_ROOT}/launch.cjs`. It selects the native MCP server for the
// current OS and CPU architecture and hands it Copilot's stdio streams.
// This approach requires a separately installed `node` on PATH.
const path = require("node:path");
const { spawn } = require("node:child_process");

// Keys are Node's `${process.platform}-${process.arch}` identifiers.
const binaries = {
  "win32-x64": ["win32-x64", "server.exe"],
  "darwin-arm64": ["darwin-arm64", "server"],
  "darwin-x64": ["darwin-x64", "server"],
};

const platform = `${process.platform}-${process.arch}`;
const binary = binaries[platform];

if (!binary) {
  console.error(`Unsupported platform: ${platform}`);
  process.exit(1);
}

// __dirname is the installed plugin root, independent of the user's project.
const executable = path.join(__dirname, "bin", ...binary);

// Inherited stdio connects the native server directly to Copilot, so MCP
// JSON-RPC messages are not parsed or proxied by this script.
const child = spawn(executable, process.argv.slice(2), {
  stdio: "inherit",
  shell: false,
});

child.once("error", (error) => {
  console.error(`Failed to start ${executable}: ${error.message}`);
  process.exitCode = 1;
});

// Stay alive while the server runs, then report its exit status to Copilot.
child.once("exit", (code, signal) => {
  if (signal) {
    console.error(`Native MCP server terminated by ${signal}`);
  }
  process.exitCode = code ?? 1;
});

// Forward shutdown requests so the native server is not left running.
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    if (!child.kill(signal)) {
      console.error(`Could not forward ${signal} to the native MCP server`);
      process.exitCode = 1;
    }
  });
}
