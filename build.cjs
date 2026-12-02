// Cross-compiles the dummy Go MCP server and copies the same binaries into
// every sample plugin. Each plugin must contain its own copy because an
// installed plugin cannot reference files outside its own directory.
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const plugins = ["native-mcp-node-launcher", "native-mcp-extension"]
  .map((name) => path.join(__dirname, "plugins", name));

const targets = [
  { goos: "windows", goarch: "amd64", directory: "win32-x64", file: "server.exe" },
  { goos: "darwin", goarch: "arm64", directory: "darwin-arm64", file: "server" },
  { goos: "darwin", goarch: "amd64", directory: "darwin-x64", file: "server" },
];

for (const target of targets) {
  const [first, ...others] = plugins.map((plugin) =>
    path.join(plugin, "bin", target.directory, target.file));
  fs.mkdirSync(path.dirname(first), { recursive: true });
  execFileSync("go", ["build", "-trimpath", "-o", first, "."], {
    cwd: path.join(__dirname, "native"),
    env: {
      ...process.env,
      CGO_ENABLED: "0",
      GOOS: target.goos,
      GOARCH: target.goarch,
    },
    stdio: "inherit",
  });
  for (const output of others) {
    fs.mkdirSync(path.dirname(output), { recursive: true });
    fs.copyFileSync(first, output);
  }
  for (const output of [first, ...others]) {
    if (process.platform !== "win32" && target.goos !== "windows") {
      fs.chmodSync(output, 0o755);
    }
    console.log(`Built ${target.goos}/${target.goarch}: ${output}`);
  }
}
