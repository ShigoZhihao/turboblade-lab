# TurboBlade Lab 0.1.0

TurboBlade Lab is a design tool for turbomachinery blades.
It runs on your own computer and opens in your web browser.
You set a 1-D design point, shape the blade, and export the geometry as a STEP file.
(A 1-D design point is a short calculation of flow rate, speed and head. It gives the flow angles at the blade edges.)
(STEP is a standard file format for 3-D solid shapes. CAD and CFD meshing programs can read it.)

![Main window](docs/images/main-window.png)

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

## Example machines

Open **Design point**, then the list **Start from example**. The list has these 12 examples:

| Name in the list | Key in `presets.json` |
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

## More documents

- [Getting started](docs/GETTING_STARTED.md): install, start, and export your first STEP file.
- [Machines](docs/MACHINES.md): the example machines and the source of their numbers.
- [Engineering model](docs/ENGINEERING_MODEL.md): conventions and the equations the tool uses.
- [Known limitations](docs/KNOWN_LIMITATIONS.md): what the results do not mean.
- [Study](docs/STUDY.md): repeatable design-of-experiments runs and CAD jobs.
- [MCP](docs/MCP.md): control the tool from another program.
- [Changelog](CHANGELOG.md): what changed in each version.

## Licence

MIT. Copyright (c) 2026 TurboBlade Lab contributors. The full text is in `LICENSE.txt`.
