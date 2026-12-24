<p align="center"><img src="web/brand/icon-192.png" alt="" width="96"></p>
<h1 align="center">TurboBlade Lab</h1>
<p align="center">Design turbomachinery blades on your own computer and export them as STEP files.</p>
<p align="center">
  <a href="#start-in-3-steps">Quick start</a> |
  <a href="#learn-the-basics">Learn the basics</a> |
  <a href="#documentation">Documentation</a> |
  <a href="CONTRIBUTING.md">Contributing</a> |
  <a href="https://github.com/ShigoZhihao/turboblade-lab/releases">Releases</a>
</p>

![Main window of TurboBlade Lab with a Francis turbine runner](docs/images/main-window.png)

TurboBlade Lab is a design tool for turbomachinery blades: pumps, fans, compressors and turbines.
It runs on your own computer and opens in your web browser.
You set a 1-D design point, shape the blade, and export the geometry as a STEP file.
(A 1-D design point is a short calculation of flow rate, speed and head. It gives the flow angles at the blade edges.)
(STEP is a standard file format for 3-D solid shapes. CAD and CFD meshing programs can read it.)

## Who it is for

- Engineers who need a blade shape for a pump, fan, compressor or turbine.
- Students who want to see how flow angles, blade angles and thickness change the shape.
- Teams that want a repeatable geometry source for CAD and for CFD meshing.
(CFD is computer simulation of fluid flow.)

TurboBlade Lab makes geometry. It does not run a flow simulation.
The 1-D calculation is a first estimate. It is not a CFD result.
Read [Known limitations](docs/KNOWN_LIMITATIONS.md) before you use a shape for real work.

## Start in 3 steps

1. Install Python 3.11, 3.12 or 3.13.
2. On this page, click **Code**, then **Download ZIP**, and unzip the file. Run `start_windows.cmd` (double-click it). The first run installs the packages, so it needs a network connection.
3. In the browser page, choose an example. Open step 7, **Export**. The cell **Periodic**, **Fluid** in the table is already chosen. Click **Export STEP** in step 7.

[Getting started](docs/GETTING_STARTED.md) shows each step with the exact buttons.

Tested platform for 0.1.0: Windows 11.
macOS and Linux are not tested for 0.1.0. The script `start_macos_linux.sh` is included but was not run for this release.

## Learn the basics

New to turbomachinery? The tool has a built-in course. It goes from the job of a pump to a finished blade in ten short chapters.
You learn with pictures that you can move, not only with text.

![The ten chapters of the course "Learn the basics"](docs/images/learn-the-basics.png)

1. Open the tool. For the course alone you do not need Python: download the ZIP, unzip it, and double-click `TurboBlade_Lab.html`.
2. Click **Learn the basics** at the bottom left of the page.
3. Choose a chapter. If the subject is new to you, start with chapter 1.
4. Move the sliders below the picture. The picture, the plots and the numbers change together. Drag a 3-D picture to turn it. Double-click it to turn it back.
5. Click **Next** for the next step. Most chapters end with **Check yourself**, a few questions with an answer and a reason.

The steps show their **sources**, with a link and, where possible, the page. [References](docs/REFERENCES.md) lists all of them.
Click **Terms and figures** to look up a word such as *hub* or *meridional view*. **Course** brings you back to the same step.
Press Escape to close the course. Your design does not change.

| Chapter | Title |
|---|---|
| 1 | Which machine fits the job? |
| 2 | How big does it get? |
| 3 | What is the side view of the machine? |
| 4 | Two observers, two speeds |
| 5 | Where does the blade-to-blade view come from? |
| 6 | How does a blade do work? |
| 7 | How do we choose the blade angles? |
| 8 | From a few numbers to a solid blade |
| 9 | How many blades, and how thick? |
| 10 | All together: design one pump |

## Example machines

Open **Design point**, then the list **Start from example**. The list has these 12 examples:

| Name in the list | Key in `turboblade/presets.json` |
|---|---|
| Radial Pump | `radial_pump` |
| Mixed Flow | `mixed_flow` |
| Axial Turbine | `axial_turbine` |
| Radial-inflow turbine | `radial_turbine` |
| Mixed-inflow turbine | `mixed_turbine` |
| Axial pump | `axial_pump` |
| Manufacturing demo (planar endwall turbine) | `manufacturing_turbine` |
| Francis turbine | `francis_turbine` |
| Propeller turbine, fixed blade angle | `propeller_turbine` |
| Low-pressure axial fan | `axial_fan` |
| Pump inducer, no cavitation model | `inducer` |
| Centrifugal compressor | `centrifugal_compressor` |

The examples show how the tool works. They are not validated designs.

## Use it with an AI agent

TurboBlade Lab has a built-in MCP server.
(MCP, the Model Context Protocol, is a standard way for an AI agent to use a tool.)
Connect a compatible agent, and ask it in plain language to create or change a design.
[MCP](docs/MCP.md) shows how to connect it and which tools it offers.

Tested on Windows 11 with one agent program: it read the design on the open page and changed the number of blades.
Other agent programs are not tested.

## Documentation

- [Getting started](docs/GETTING_STARTED.md): install, start, and export your first STEP file.
- [Machines](docs/MACHINES.md): the example machines and the source of their numbers.
- [Engineering model](docs/ENGINEERING_MODEL.md): conventions and the equations the tool uses.
- [References](docs/REFERENCES.md): the papers and books behind the tool, with the page or equation that it uses.
- [Known limitations](docs/KNOWN_LIMITATIONS.md): what the results do not mean.
- [Study](docs/STUDY.md): repeatable design-of-experiments runs and CAD jobs.
- [MCP](docs/MCP.md): control the tool from another program.
- [Changelog](CHANGELOG.md): what changed in each version.

## What is in each folder

| Path | Content |
|---|---|
| `start_windows.cmd`, `start_macos_linux.sh` | Start scripts. They install the packages and open the page |
| `app.py` | The local web server. The start scripts run it |
| `mcp_server.py` | The MCP server for agent programs |
| `TurboBlade_Lab.html` | The page as one file, built from `web/` |
| [`turboblade/`](turboblade/README.md) | Python code: geometry, 1-D design point, CAD solids and STEP export |
| `web/` | Source of the page (JavaScript, HTML, CSS and images) |
| `study/` | Parametric studies: plan, jobs, results and command line |
| `docs/` | Documentation |
| `examples/` | A study file to start from |
| `schemas/` | JSON schemas of the study files and the MCP tools, built from the code |
| `scripts/` | Build scripts for the page, the schemas and the reference list |
| `tests/` | Tests |
| `workspace/` | Your saved designs and exports. Git ignores them |

## Contributing

Bug reports, ideas and pull requests are welcome. Read [Contributing](CONTRIBUTING.md) first.
Report a security problem as described in [Security](SECURITY.md), not in a public issue.

## Licence

This repository is licensed under the [MIT License](LICENSE.txt). Copyright (c) 2026 TurboBlade Lab contributors.
The licence covers the original code and documentation in this repository.
The packages in `requirements.txt` are installed separately and keep their own licences.
