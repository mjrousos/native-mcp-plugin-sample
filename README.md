# Native MCP server in a cross-platform Copilot plugin

Native MCP servers often ship a separate executable for each operating system
and CPU architecture. An MCP server configuration names one command and cannot
choose between OS-specific commands itself. This sample shows **two ways** to
bundle Windows x64, macOS Apple Silicon, and macOS Intel builds in one Copilot
plugin and run the right one automatically:

| | Approach 1: Node.js launcher | Approach 2: Copilot extension |
| --- | --- | --- |
| Plugin | `plugins\native-mcp-node-launcher` | `plugins\native-mcp-extension` |
| How the server is registered | Static `mcp.json` runs `node launch.cjs` | `extension.mjs` calls `joinSession({ mcp: ... })` |
| Who runs the selection script | A separately installed `node` on PATH | Copilot's built-in JavaScript runtime |
| User must install Node.js | **Yes** | **No** |
| Copilot features required | Standard plugin MCP support | **Experimental** CLI extensions |
| MCP server name | `native-platform-node` | `native-platform-extension` |

Both plugins bundle the same native binaries and expose the same
`native_platform` tool. Install **one** of them; they use different server
names so installing both does not conflict, but you would see the tool twice.

The dummy server is written in Go to make native cross-compilation easy, with no
external dependencies or platform-specific compiler toolchains. You can replace
its executables with any native MCP server that communicates over stdio.
End users do not need Go.

## Which approach should I use?

Both approaches keep your MCP server native: there is no need to rewrite it in
JavaScript, wrap its tools, or run an HTTP service.

**Use the Copilot extension (approach 2)** when your users run different
operating systems or architectures **and** you cannot rely on them having
Node.js installed. It depends only on Copilot itself.

- Pros: no Node.js prerequisite; the selection logic is about 40 lines;
  Copilot still owns and manages the native server process, exactly as with
  `mcp.json`.
- Cons:
  - **Experimental.** CLI extensions and MCP registration through
    `joinSession` require `copilot --experimental` (or
    `/settings experimental on`) and may change. This is the largest risk.
  - **Extensions run arbitrary code** with the user's privileges in every
    session that loads the plugin. Some organizations restrict extensions, and
    it asks for more trust than a declarative `mcp.json`.
  - **Limited validation.** This sample has been tested with Copilot CLI on
    Windows x64 with `node` absent from PATH. It has not been verified on macOS
    or in Copilot App.

**Use the Node.js launcher (approach 1)** when you can rely on users having
Node.js 22 or later on PATH, or when you need to avoid experimental features
and extension code.

- Pros: uses only stable, declarative plugin MCP configuration; works wherever
  plugin MCP servers work.
- Cons: users must install Node.js separately. Installing Copilot CLI or
  Copilot App does **not** provide a general-purpose `node` command, even though
  Copilot contains its own JavaScript runtime.

**Use neither** if every user runs the same OS and architecture. A plain
`mcp.json` whose `command` is `${PLUGIN_ROOT}/bin/<platform>/server` is simpler
than both approaches.

In both approaches, selection follows the architecture of the process running
the selection script, not necessarily the physical machine. For example, an x64
process running under Rosetta on Apple Silicon selects the Intel binary.

## Approach 1: Node.js launcher (`plugins\native-mcp-node-launcher`)

```text
Copilot reads plugin.json and mcp.json
    |
    | starts `node ${PLUGIN_ROOT}/launch.cjs`  (node must be on PATH)
    v
launch.cjs reads OS + architecture
    |
    | starts exactly one native executable with inherited stdio
    v
Native MCP server handles initialize, tools/list, and tools/call
```

1. `mcp.json` names `node` as the command and `${PLUGIN_ROOT}/launch.cjs` as
   its argument. Copilot resolves `${PLUGIN_ROOT}` to the installed plugin
   directory.
2. `launch.cjs` maps `process.platform` and `process.arch` to a binary under
   `bin`, building the path from `__dirname` so it is independent of the user's
   project directory and safe with spaces.
3. It spawns the binary with `stdio: "inherit"` and `shell: false`. MCP
   messages flow directly between Copilot and the native server; the launcher
   does not parse or proxy them.
4. The launcher stays alive while the server runs, forwards `SIGINT` and
   `SIGTERM`, reports launch failures on stderr, and returns the server's exit
   code.

The `node` command must be discoverable on the PATH inherited by the Copilot
process. Restart the terminal or app after installing Node.js or changing PATH.

## Approach 2: Copilot extension (`plugins\native-mcp-extension`)

```text
Copilot loads the plugin's extension with its own JavaScript runtime
    |
    | extension selects a bundled binary and registers it with joinSession()
    v
Copilot starts and manages the native stdio MCP server
    |
    v
Native MCP server handles initialize, tools/list, and tools/call
```

1. Copilot discovers
   `com.github.copilot\extensions\native-mcp\extension.mjs` in the plugin and
   runs it with Copilot's JavaScript runtime. Agent Plugins 1.0 plugins must use
   this namespaced location; a root-level `extensions` folder is not loaded.
   The plugin manifest repeats this location under
   `extensions.com.github.copilot.path` to make the extension's entry point
   visible to readers. This is descriptive metadata; Copilot discovers the
   extension by its required location. Copilot also supplies the
   `@microsoft/copilot-sdk` import; the plugin does not install that package.
2. The extension resolves the installed plugin root from its own file URL, then
   selects an absolute binary path using `process.platform` and `process.arch`.
   It checks that the binary exists and is executable so failures name the path.
3. The extension passes that path to `joinSession({ mcp: { servers: ... } })`.
   This plugin has no `mcp.json` and no separate launcher.
4. Registration is enough: the extension does not spawn the binary or call
   `startServer`. Copilot manages the server process and its MCP stdio
   connection. It may start the server during discovery, before a tool is called.

The extension has no `extension.json` sidecar, so it starts eagerly and
registers the server when each session loads the enabled plugin. It reloads
when the foreground session is replaced, such as with `/clear`. The extension's
own stdout is used by its SDK connection; the native server gets its own stdio
connection to Copilot.

Installing or enabling this plugin means trusting and running its extension
code on your computer in each session that loads it. The extension runs with
your user privileges, subject to local Copilot and operating-system controls.
Review the source before installing.

## Contents

```text
.github\plugin\marketplace.json        Lists both plugins
plugins\
  native-mcp-node-launcher\            Approach 1
    plugin.json
    mcp.json
    launch.cjs
    bin\...                            Native executables (copy)
  native-mcp-extension\                Approach 2
    plugin.json
    com.github.copilot\extensions\native-mcp\extension.mjs
    bin\...                            Native executables (copy)
native\                                Dummy Go server source (shared)
build.cjs                              Builds binaries into both plugins
package.json
test\server.test.cjs
```

| File or directory | Used by | Responsibility |
| --- | --- | --- |
| `.github\plugin\marketplace.json` | Both | Lists both plugins and their repository-relative sources. |
| `plugins\*\plugin.json` | Each plugin | Plugin identity, version, and format declaration. |
| `plugins\native-mcp-node-launcher\mcp.json` | Approach 1 | Registers the server as `node ${PLUGIN_ROOT}/launch.cjs`. |
| `plugins\native-mcp-node-launcher\launch.cjs` | Approach 1 | Selects a binary and runs it with inherited stdio. |
| `plugins\native-mcp-extension\plugin.json` | Approach 2 | Identifies the plugin and documents the extension entry point in client-specific metadata. |
| `plugins\native-mcp-extension\com.github.copilot\extensions\native-mcp\extension.mjs` | Approach 2 | Selects a binary and registers it with the session. |
| `plugins\*\bin` | Each plugin | Prebuilt native executables required at runtime. |
| `native` | Developers only | Dummy Go server source, needed only to rebuild the binaries. |
| `build.cjs` | Developers only | Cross-compiles the dummy server and copies it into both plugins. |
| `package.json` | Developers only | Build and test commands; no third-party JS dependencies. |
| `test\server.test.cjs` | Developers only | Tests marketplace linkage, both selection scripts, and the host-platform server. |

Each plugin carries its own copy of the binaries because an installed plugin
cannot reference files outside its own directory. Paths below are relative to
either plugin root.

| Selection process platform | Native executable |
| --- | --- |
| Windows x64 (`win32-x64`) | `bin\win32-x64\server.exe` |
| macOS Apple Silicon (`darwin-arm64`) | `bin\darwin-arm64\server` |
| macOS Intel (`darwin-x64`) | `bin\darwin-x64\server` |

Other platforms, including Linux and Windows ARM64, fail with an explicit
`Unsupported platform` diagnostic.

The server's `native_platform` tool returns the OS and architecture compiled
into the running Go executable. The Go implementation is a small protocol
demonstration, not a production MCP framework; use your existing MCP
implementation or SDK for a real server.

## Install and try it in Copilot CLI

Register the GitHub marketplace:

```powershell
copilot plugin marketplace add mjrousos/native-mcp-plugin-sample
```

If you installed an earlier version of this sample, which used the plugin name
`native-mcp-plugin-sample`, uninstall it first with
`copilot plugin uninstall native-mcp-plugin-sample@native-mcp-samples` and run
`copilot plugin marketplace update native-mcp-samples`.

### Approach 1: Node.js launcher

Install Node.js 22 or later and make sure `node` is on PATH, then:

```powershell
copilot plugin install native-mcp-node-launcher@native-mcp-samples
copilot
```

In the session, run `/mcp list` and confirm `native-platform-node` is
connected.

### Approach 2: Copilot extension

Node.js is not required. Install the plugin and start a session with
experimental features enabled:

```powershell
copilot plugin install native-mcp-extension@native-mcp-samples
copilot --experimental
```

Alternatively, run `/settings experimental on` in Copilot CLI and restart. In
the new session, run `/extensions manage` and confirm the plugin's `native-mcp`
extension is listed and enabled. Then run `/mcp list` and confirm
`native-platform-extension` is connected. Because the extension registers the
server at session runtime, inspect it with `/mcp list` inside the session
rather than the shell command `copilot mcp list`, which shows configuration.

### Call the tool

Ask Copilot:

> Call the native_platform tool and tell me which OS and architecture it reports.

For example, Copilot invokes the tool through the extension's MCP server:

![Copilot CLI calling native_platform through the native-platform-extension MCP server](docs/images/native-platform-tool.png)

The Windows x64 binary returns:

```text
Hello from a native MCP server! OS=windows ARCH=amd64
```

The macOS binaries report `OS=darwin` and either `ARCH=arm64` or `ARCH=amd64`.
In both approaches the response comes from a native executable, not from
JavaScript.

### Update or try local edits

To pick up new versions:

```powershell
copilot plugin marketplace update native-mcp-samples
copilot plugin update <plugin-name>@native-mcp-samples
```

To try local edits instead of the marketplace copy, first disable the installed
copy (`copilot plugin disable <plugin-name>@native-mcp-samples`) so the same
server is not registered twice. Then run from the plugin's directory, adding
`--experimental` for the extension plugin:

```powershell
copilot --plugin-dir .
```

Afterward, re-enable the marketplace plugin with `copilot plugin enable`.

## macOS distribution

When copying from Windows, preserve or restore executable permissions for the
macOS binaries in **both** plugins. In a macOS terminal, from the repository
root:

```bash
chmod +x plugins/*/bin/darwin-*/server
```

For Git distribution, record their executable bits in the Git index. For archive
distribution, create an archive that preserves Unix permissions. These locally
built sample binaries are not Developer ID signed or notarized; production
distribution must account for your normal macOS signing and Gatekeeper workflow.

## Rebuild and test

These are **developer** prerequisites, not plugin-user prerequisites: tests
require Node.js 22 or later; rebuilding also requires Go 1.22 or later. Run from
the repository root:

```powershell
npm run build
npm test
```

The build produces Windows x64, macOS ARM64, and macOS x64 binaries using Go's
cross-compiler with CGO disabled, and copies each into both plugins. No platform
SDKs or downloaded modules are needed. Each binary is self-contained.

The tests check that:

- the marketplace lists both plugins, each with only its own mechanism, and
  that both plugins bundle identical binaries;
- the Node.js launcher rejects unsupported platforms and relays a full MCP
  exchange to the host-platform binary;
- the extension registers the right binary for every supported platform (with
  only the SDK connection replaced by a test stub), from a path containing
  spaces, and reports unsupported platforms and missing binaries;
- the host-platform native binary handles initialization, tool discovery and
  invocation, ping, malformed input, and errors from a different working
  directory.

On a host without a bundled binary, the native protocol tests are skipped.

The server supports protocol versions `2024-11-05`, `2025-06-18`, and
`2025-11-25`. For other requested versions it proposes `2025-11-25`; the client
must support that version to continue. It deliberately does not negotiate
`2025-03-26`, which requires JSON-RPC batching that this sample does not implement.

The automated tests do not require authentication or model requests. With
Copilot CLI 1.0.115-3 on Windows x64, the extension plugin registered and called
the native server with `node` absent from Copilot's PATH, including from a
relocated plugin path containing spaces. The macOS binaries can be
cross-compiled on Windows, but must also be tested on macOS.

## Apply this technique to your own native MCP server

Start from the plugin for the approach you chose and copy it as a whole.

1. **Build your native releases.** Produce one executable for each OS and CPU
   architecture you support using your server's build system and toolchains.
2. **Copy the releases into `bin`.** Replace the existing files or update the
   `binaries` mapping in `launch.cjs` or `extension.mjs`. Include any required
   DLLs, shared libraries, and resource files. The sample's Go binaries are
   self-contained, but that is not necessarily true of other native binaries.
3. **Rename the server and plugin.** Change the server name
   (`native-platform-node` in `mcp.json`, or `native-platform-extension` in the
   `joinSession` call); tool names still come from your server's `tools/list`
   response. Update the plugin name, version, and description in both
   `plugin.json` and the marketplace catalog.
4. **Supply startup options if needed.**
   - Launcher: add arguments to `args` in `mcp.json` (they are forwarded to the
     native server) or an `env` object.
   - Extension: the server configuration can include `args`, `env`, and
     `workingDirectory` alongside `type` and `command`, for example:

     ```javascript
     args: ["--transport", "stdio"],
     workingDirectory: pluginRoot,
     env: { EXAMPLE_SETTING: "value" },
     ```

   These options are illustrative; the dummy server does not need them.
5. **Replace the sample-only build and tests.** `npm run build` overwrites the
   binaries with the Go dummy server. Update or remove `build.cjs`, the `native`
   sources, and the build command, and adapt the tests to your server.
6. **Test and distribute the whole plugin.** Exercise registration, discovery,
   and a tool call on every supported OS and architecture. Preserve executable
   permissions, handle signing and native dependencies, and include the
   selection script and binaries in the marketplace plugin.

To add another platform, include its native executable and add a mapping to
`binaries`. For example, a Linux x64 build in `bin\linux-x64\server` needs:

```javascript
"linux-x64": ["linux-x64", "server"],
```

If you are still using the Go sample, also extend the build script's `targets`
array with `goos: "linux"` and `goarch: "amd64"`. Node calls the architecture
`x64`, whereas Go calls that target `amd64`. A mapping alone does not produce
the binary or make it compatible with every Linux distribution.

Keep native server diagnostics on stderr: its stdout is reserved for MCP
JSON-RPC messages. With the extension, Copilot owns the server process, so do
not spawn the server from the extension or connect it to the extension's stdio.

## Troubleshooting

| Symptom | Approach | Check |
| --- | --- | --- |
| Server fails with `node` not found | 1 | Install Node.js 22+ and make sure `node` is on the PATH Copilot inherits; restart the terminal or app. |
| Extension or server is missing | 2 | Start a new session with experimental features enabled; check that the plugin and extension are enabled in `/plugin` and `/extensions manage`. |
| `Unsupported platform` | Both | Check the selection process's OS/architecture and add a matching executable and mapping. |
| Binary missing or fails to start | Both | Confirm the selected binary and any required runtime libraries are present in the installed plugin. Inspect `/mcp list` for the failure. |
| Permission denied on macOS | Both | Restore executable permissions and check the platform's signing/quarantine diagnostics. |
| Server starts but MCP fails | Both | Keep stdout protocol-only, use stdio mode, and inspect stderr for native dependency or startup errors. |
| Tool appears twice | Both | Only one of the two sample plugins should be enabled. |
| Local edits are not reflected | Both | Use `--plugin-dir` from the plugin directory in a new session, or publish changes and update the marketplace plugin. |

## References

- [Creating a Copilot CLI extension](https://docs.github.com/en/copilot/tutorials/create-an-extension)
- [Creating a Copilot CLI plugin](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/plugins-creating)
- [Creating and sharing a plugin marketplace](https://docs.github.com/en/copilot/how-tos/copilot-on-github/customize-copilot/create-and-share-plugin-marketplaces)
- [Copilot CLI plugin reference](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-plugin-reference)
