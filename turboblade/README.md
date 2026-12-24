# turboblade

The Python package of TurboBlade Lab. `app.py`, `mcp_server.py` and `study/` in the main folder use it.

| File | What it does |
|---|---|
| `blade_core.py` | The design data, its checks, the blade geometry, and writing and checking the STEP files. Command line: `python -m turboblade.blade_core --help` |
| `hydraulics.py` | 1-D design point and velocity triangles, for liquids and for a perfect gas |
| `passage_regions.py` | Inlet and outlet regions of the meridional view |
| `runner_cone.py` | Optional runner cone |
| `wall_solids.py` | Optional hub solid and shroud solid: data, checks and start shapes |
| `manufacturing.py` | Fillets, trailing edge, end gaps, and the solids for each export choice |
| `runner_solid.py` | Runner solid in CAD: hub solid, blades and shroud solid in one body |
| `periodic_sheet.py` | Curved cut surfaces for one blade passage |
| `service.py` | Saving of designs and exports in the folder `workspace/` |
| `commands.py` | The list of commands that buttons, keyboard, HTTP and MCP share |
| `ui_bridge.py` | HTTP entry for the commands, and the live link to the open page |
| `version.py` | Version numbers |
| `presets.json` | The 12 example machines |

`web/geometry.js` and `web/hydraulics.js` repeat the geometry and the 1-D calculation for the page. Tests compare both sides.
