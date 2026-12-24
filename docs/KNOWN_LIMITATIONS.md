# Known limitations

This page lists what TurboBlade Lab 0.1.0 does not do and what its results do not mean.
Back to the [README](../README.md).
Read it before you give a STEP file to another person or use it for real work.

## What the results mean

- The tool makes geometry. It does not run a flow simulation, a strength calculation or a mesh.
- The 1-D design point is a first estimate of the velocity triangles. It does not predict head, power, efficiency or pressure ratio of the real machine.
  The page and the numbers say "assumed 1-D design point". The values in the examples are placeholders (`example_only`).
- The check in step 6 is a screen. A pass does not prove that the blade is good. It does not prove that blades do not touch each other.
- A STEP file that passes the checks of the tool is a valid, closed solid. The checks do not show that the shape is good for manufacture or for meshing.
  Reading the file in other tools was not tested.
- Blade thickness is a free choice. The tool does no stress calculation.
- The tool does not model slip (except through your deviation target), losses by type, leakage, cavitation, shocks, a diffuser or off-design points.
  The gas model is for a pump kind only. See [Engineering model](ENGINEERING_MODEL.md).
- The example machines are not validated designs. See [Machines](MACHINES.md).

## Platform and tests

- Tested platform for 0.1.0: Windows 11 only.
- macOS and Linux: not tested for 0.1.0. The start script `start_macos_linux.sh` is included, but it was not run for this release.
- The first package installation on a new computer was not tested.
- The 3-D preview was not tested with real graphics hardware.
- The page is a local server on `127.0.0.1`. It checks origin and host, but it has no login. Use it only on your own computer. Do not make it reachable from a network.
  The size limits on requests are not a full protection against heavy use.
- The MCP interface (control from another program) was tested with its own test client over standard input and output, and on Windows 11 with one agent program that read the open design and changed the number of blades. Other agent programs and the official client libraries were not tested.
  MCP "annotations" are hints. The service itself enforces the rules. See [MCP](MCP.md).

## Not in the tool

- Mesh generation, solver runs and the acceptance of results of other programs.
- Native file formats of other CAD programs. The tool writes STEP only.
- Several workers, a job queue for a cluster, user accounts and a public or cloud service.
- Rebuilding the workspace database, cache or job history from a Study ZIP file.
- Free nonlinear constraints, unit conversion, an optimiser and active learning in a Study.
- A check of the results of an outside simulation that you give to the tool. A file with results is an opaque file for the tool.
  Renaming synthetic data or ticking a check does not make it real simulation data.

## Geometry limits

- Arbitrary trim curves in the meridional plane, orthogonal meridional grids, a minimum-gap rule between normals, exact conic edges with smooth joins,
  full tool-access checks for machining, and flow-normal throat areas are not in the tool.
- The trailing-edge bevel is a cut along a section with a U fraction. It is not a general machining plane.
- Fillets depend on the CAD kernel and on the supported shapes. The tool does not use a smaller radius or leave out a fillet when a fillet fails. It refuses the export.
- A valid CAD solid does not mean that the part is good for manufacture or for meshing.

## STEP export

The six choices (periodic or full 360 degrees; fluid, solid or both) are in [Getting started](GETTING_STARTED.md).

- The runner solid is the impeller: blades, fillets, the hub solid, the shroud solid when it is on and the runner cone when it is on.
  It is not a block of raw material. It is not a mechanical design check.
- The tool does not estimate the hub or shroud shape. You design both in step 2, **Meridional shape** (design keys `hub_solid` and `shroud_solid`).
  A solid choice without an enabled hub solid is refused. None of the 12 examples has a hub solid.
- The shroud solid is optional. Without it the runner is open. An enabled shroud solid needs a shroud end gap of 0.
- Each solid has a geometric start shape. It is not a recommendation.
  The hub start shape is a disc 5 mm behind the hub wall with an open bore of 0.3 times the smallest hub radius.
  The shroud start shape is a ring of 5 mm thickness. The tool refuses it when the ring folds. Then use a smoother shroud curve or your own points.
- Every profile must keep r at 0.5 mm or more, must not cross itself and must not enter the flow passage. The hub and the shroud profile must not overlap.
- The old design key `runner_solid` is refused. Remove it and turn on Hub solid (and Shroud solid) in step 2.
- With the runner cone, only the full 360 degree choices are available.
- With a hub end gap (blades not attached to the hub), no runner solid is made.
- The box of the periodic cut surfaces depends on the solids that are on. So a periodic fluid export can change a little when you switch a solid on or off.
- The fluid volume gate compares the fluid volume with a second calculation. The limit is 1e-3 relative.
  For the example `manufacturing_turbine` the difference is 3.83e-5. The cause is not known.
- Export with a splitter needs about 4 GB of memory at its peak. This was measured with one splitter layout only.

## Export runs of the new examples

The exports below ran through the program code (not through the browser page) on Windows 11, once for each case, with the files of this version.
Two cases also ran from the browser page with `centrifugal_compressor`: **Periodic, Fluid** (about 24 seconds), and **Periodic, Fluid and solid** with Hub solid switched on, as the **Hub solid needed** button does (about 63 seconds).

- **Periodic, Fluid** and **Full 360, Fluid** for `francis_turbine`, `propeller_turbine`, `axial_fan`, `inducer` and `centrifugal_compressor`:
  all 10 runs wrote a STEP file that passed the checks. The longest took 21 seconds (compressor, periodic).
- **Periodic, Solid**, **Periodic, Fluid and solid**, **Full 360, Solid** and **Full 360, Fluid and solid** for the same five examples, with the hub start shape switched on and the shroud solid off:
  all 20 runs wrote a STEP file that passed the checks. The longest took 162 seconds (compressor, full 360, fluid and solid).
- Not tested: a shroud solid on these examples, a shroud end gap above 0, other hub shapes, and the other runs through the browser page.
- Times include other work on the same computer. Your times can be different.
