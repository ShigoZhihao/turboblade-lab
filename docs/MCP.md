# MCP server

Version 0.1.0. Licence: MIT, copyright TurboBlade Lab contributors.

Back to the [README](../README.md).

MCP means Model Context Protocol. It is a standard way for an outside client
program to call tools of another program. TurboBlade Lab has an MCP server. A client
that speaks MCP can then read and change designs, run studies, and export STEP
files, without the page.

You do not need the MCP server to use TurboBlade Lab. The server is optional.

Tested platform: Windows 11 only. macOS and Linux are not tested for 0.1.0.

## Start the server

The server is the file `mcp_server.py`. It reads and writes JSON-RPC messages
(a small message format based on JSON), one message per line, on standard input and
standard output ("stdio"). A client program starts the server itself. You do not
start it by hand in normal use.

To start it by hand, run this in the repository folder:

```
.venv\Scripts\python.exe mcp_server.py
```

The server waits for messages. Press Ctrl+C to stop it.

Standard output carries only protocol messages. Other output goes to standard error.

Both the server and the app must use the same workspace folder. The default is
`workspace/` in the repository. To change it, set `TURBOBLADE_WORKSPACE` in the
environment of both programs.

## Client configuration

Most clients take a command and a list of arguments. A typical configuration in JSON:

```json
{
  "mcpServers": {
    "turboblade": {
      "command": "<path to the repository>/.venv/Scripts/python.exe",
      "args": ["<path to the repository>/mcp_server.py"],
      "env": { "TURBOBLADE_WORKSPACE": "<path to the repository>/workspace" }
    }
  }
}
```

Replace each `<path to the repository>` with the full path of your copy. Use the
Python from `.venv`, because it has the needed packages. The exact file name and
layout depend on your client. Read the manual of your client.

Tested on Windows 11 with one agent program: it read the design on the open page and changed the number of blades.
Other agent programs are not tested.
The check below uses a short test script.

## Check the server

This script starts the server, sends `initialize` and `tools/list`, and prints the
number of tools. Run it with the Python from `.venv`, in the repository folder.

```python
import json, subprocess, sys

p = subprocess.Popen([sys.executable, "mcp_server.py"], stdin=subprocess.PIPE,
                     stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                     text=True, encoding="utf-8")

def call(message):
    p.stdin.write(json.dumps(message) + "\n")
    p.stdin.flush()
    return json.loads(p.stdout.readline())

hello = call({"jsonrpc": "2.0", "id": 1, "method": "initialize",
              "params": {"protocolVersion": "2025-06-18", "capabilities": {},
                         "clientInfo": {"name": "check", "version": "1"}}})
print(hello["result"]["serverInfo"])
p.stdin.write(json.dumps({"jsonrpc": "2.0", "method": "notifications/initialized"}) + "\n")
p.stdin.flush()
tools = call({"jsonrpc": "2.0", "id": 2, "method": "tools/list"})["result"]["tools"]
print(len(tools))
p.stdin.close()
```

Tested result on Windows 11: the server answered with protocol revision
2025-06-18, and `tools/list` returned **117 tools**. Resources: 3. Resource
templates: 3. Prompts: 1.

The server also supports older revisions (2024-11-05, 2025-03-26) and the newer
stateless revision 2026-07-28. The newer revision was not tested.
Source: `mcp_server.py`.

## The tools

There are 117 tools. They come from the command list in `web/commands.json`. Each
command is one tool. The file `schemas/mcp-tools.json` lists the first 33 tools
(the 10 `blade_*` tools, the 5 project tools and the 18 study tools)
together with their schemas.

Tools have two kinds (the `kind` field in `web/commands.json`):

- **service** tools (36). They run inside the server. They work without the app.
- **page** tools (81). They act on the open page of the app. The server sends them
  to the running app at `http://127.0.0.1:8765`. For these tools, the app must run
  and a browser page must be open on it.

Counts by group (source: `web/commands.json`, counted with a script):

| Group | Tools | Kind | What the tools do |
|---|---|---|---|
| Stored designs (`design_store`) | 12 | service | Create, read, patch, check and export saved designs. Names: `blade_presets`, `blade_create`, `blade_get`, `blade_patch`, `blade_validate`, `blade_export`, `blade_clearance`, `blade_compare`, `blade_triangles`, `blade_fit_edges`, `design_preview`, `design_hydraulics`. |
| Projects (`project`) | 5 | service | `project_create`, `project_list`, `project_get`, `project_export`, `project_import`. |
| Studies (`study`) | 18 | service | The study feature: `study_capabilities`, `study_variables`, `study_preview`, `study_create`, `study_list`, `study_get`, `study_cases`, `study_case_get`, `study_start`, `study_jobs`, `study_job_get`, `study_cancel`, `study_recover`, `study_events`, `study_bundle`, `study_result_register`, `study_results`, `study_dataset_export`. See [STUDY.md](STUDY.md). |
| Local export (`export`) | 9 | 1 service, 8 page | `export_preview` (service); the others set the export choice, control the preview, and write the chosen CAD from the page. |
| Application (`app`) | 6 | page | Page state, command palette, theme, help, dialogs, and `study_open`. |
| Working design (`working_design`) | 4 | page | Read, edit, load and save the design that is open in the page. |
| History (`history`) | 3 | page | Undo, redo, list. |
| Steps and selection (`navigation`) | 5 | page | Open a step, move between steps, select a layer or a blade. |
| Model (`model`) | 15 | page | Layers, stations, angle positions, NACA clip, mode, flow direction, transforms, model properties, output layers, surface, edges, comparison, gas inputs and cuts. |
| Inlet and outlet regions (`regions`) | 7 | page | Passage regions at inlet and outlet. |
| Runner cone (`cone`) | 6 | page | The cone at the hub outlet. |
| Hub and shroud solids (`solids`) | 6 | page | The hub solid and the shroud solid. |
| 3D view and page layout (`view`) | 10 | page | Camera, display, shroud and render mode, clip, snapshot, and the page layout (`frame_set`: step list collapse, column widths, view heights). |
| View panels (`dock`) | 7 | page | Open, close and arrange panels. |
| Plots (`plot`) | 4 | page | `plot_set`, `layer_display_set`, `plot_export_csv`, `view_copy`. |
| Total | 117 | 36 service, 81 page | |

Each tool has an input schema. The server checks the arguments against the schema
before it does anything. It refuses unknown fields, wrong types, numbers that are not
finite, and bad paths. An error comes back as a tool result with `isError: true`.

The server also gives three resources (`turboblade://capabilities`,
`turboblade://schemas/study-spec`, `turboblade://schemas/project`), three resource
templates (`turboblade://project/{id}`, `turboblade://study/{id}`,
`turboblade://job/{id}`) and one prompt (`plan_blade_study`).

## Safety notes

Each tool carries hints: read-only, destructive, idempotent. A client may use them
to ask you before it runs a tool. The hints are not a security barrier.

Counted from the tool list that the server returned:

- 30 tools are read-only.
- 87 tools change something.
- 5 tools are marked destructive: `study_cancel`, `study_recover`,
  `region_control_remove`, `solid_point_remove`, `cone_control_remove`.

What the tools change:

| Tool | Writes |
|---|---|
| `blade_create`, `blade_patch`, `blade_fit_edges` | A new design in the workspace. The old design stays unchanged. |
| `blade_export` | STEP files in the workspace. |
| `blade_clearance` | One line in the workspace event log. It writes no file. |
| `project_create`, `project_import`, `study_create` | Records in the workspace database. |
| `study_start` | Starts CAD build processes on your computer. It uses processor time and disk space. It never starts a flow solver. |
| `study_cancel`, `study_recover` | Stops the running CAD process, or marks stale jobs. Finished cases stay. |
| `study_bundle`, `study_dataset_export` | A ZIP file or a manifest in the workspace. |
| `study_result_register` | Copies files from `workspace/incoming/` into the workspace. |
| `working_design_edit`, `working_design_load`, `working_design_save` and the other page tools | The design that is open in the page. Use `history_undo` to undo. |
| `export_choice_write` | Writes the chosen CAD export from the page. |

Other facts:

- There is no tool that runs a shell command, a script, a web request, or reads or
  writes a file at a path that you give. Study files are read and written only under
  the workspace folder.
- The page tools reach the app only on the same computer. The app address must
  start with `http://` and name a loopback host (`127.0.0.1`, `localhost` or `::1`).
  The address comes from `TURBOBLADE_APP_URL`. The default is `http://127.0.0.1:8765`.
  Another address is refused, so that design data does not leave your computer.
- A page tool returns an error when the app is not running (`AppNotRunning`), when
  no page is open (`NoOpenPage`), or when the page does not answer in time (`PageTimeout`).
- The server does not include a model. The client program that you connect brings it.
  Review each change that a client makes to your designs.
- Back up your workspace folder before a long unattended session.

## Typical study flow by tools

1. `study_capabilities`, then `project_create` (or `project_get`) and `study_variables`.
2. `study_preview`, then `study_create`.
3. `study_start` with a unique `request_key` and a small `max_cases`.
4. `study_job_get` until the job ends. Then `study_cases`, `study_case_get`, `study_bundle`.

## Facts and sources

| Fact | Source |
|---|---|
| Start, protocol, app address, errors | `mcp_server.py` |
| Tool and group counts | `web/commands.json` (counted); `tools/list` run on Windows 11, 2026-12-20 |
| The 33 first tools, resources, prompt | `schemas/mcp-tools.json` |
| Tool hints | `tools/list` result |
| Protocol text | Model Context Protocol specification, revision 2025-06-18, section "Tools" |
