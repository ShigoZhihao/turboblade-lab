# Changelog

## Not released

- "Learn the basics" is now an interactive course with ten chapters: which machine, how big, side view, velocities, blade-to-blade view, work, blade angles, from numbers to a solid blade, blade count and thickness, and the whole design.
  Each step, apart from the questions at the end, has a picture, controls, one sentence about the present state, and its sources. The former page is still there as "Terms and figures".
- New document [References](docs/REFERENCES.md): every paper and book behind the tool and the course, with the page or equation that it uses.
- The [Engineering model](docs/ENGINEERING_MODEL.md) describes the blade definition and the CAD surfaces in more detail.
- The command `learn_open` opens a chapter and a step of the course.

## 0.1.0 – first public release

This is the first public version. It contains these parts.

### Design
- 12 example machines in two groups: "Prime mover (turbine)" and "Driven machine (pump, compressor, fan, inducer)".
- 1-D design point for liquids, and a perfect-gas design point for compressors and fans: Mach numbers, static states and a choke check.
  A physical refusal (for example choking) is shown as status REFUSED with the reason and the maximum mass flow.
- Meridional view: inlet and outlet regions, guide lines (centroid, throat, orthogonal, equal distance), draggable cut ends, flow arrow, point dialog.
- Hub solid and shroud solid, designed in the meridional view.
- Output layers: set the span fractions of the output, or place them by equal annulus area.
- Model properties: description, designer and comment. They do not change the geometry id.
- Whole-design transforms: scale, shift Z, flip Z, reverse span, reverse rotation, zero mean theta, stack on centroid. Each one is one undo step.

### Views and data
- Graph panel with eight x axes and eleven quantities, and CSV export of the plotted points.
- Passage metrics: flow area along the meridional path, section area, geometric throat, blade-to-blade throat.
- Angle and thickness dialog for the LE, middle and TE of a layer.
- 3D view: Wireframe, Shaded and Metal render modes, axial and meridional cut planes, colour and opacity per group.
- A stored comparison design is drawn in the thickness, blade-to-blade and graph views.
- HTML report in one file, with no network links. Copy the active view as an image or as CSV.
- Window layout: collapse the step list to a strip of step numbers, and drag the borders between the areas to resize them. Double-click a border to reset it.

### STEP export
- Six choices: one passage or the full 360 degrees, each as fluid, solid, or fluid and solid.
- The periodic cut surfaces follow the blade. Fluid and solid share their interface faces.
- Designs with splitter blades export in all six choices.
- Each STEP file is read back and checked: valid, closed, number of solids, and a volume change of at most 1e-5 relative.
- The 3D preview of an export choice uses a mesh with a fixed 0.25 mm deflection.

### Control from other programs
- MCP server (stdio) with the core tools, and the same page commands through a local HTTP route.
- Parametric studies with repeatable case ids (see docs/STUDY.md).
- The page checks each design with the same limits and messages as the server.
