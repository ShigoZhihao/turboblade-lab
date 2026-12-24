# Example machines

TurboBlade Lab 0.1.0 has 12 example machines.
Open step 1, **Design point**. Choose one in the list **Start from example**.
Back to the [README](../README.md).

The examples show how the tool works. They are not validated designs.
Each example is one entry in `turboblade/presets.json`.
Every value on this page comes from `turboblade/presets.json` or from a calculation that was run with the tool code.
Not tested: how each example looks in the browser page, and any use on macOS or Linux.

## The 12 examples

"Pump" and "turbine" are the two machine kinds of the tool.
A pump adds work to the fluid. A turbine takes work from it.
Compressors, fans and inducers use the kind "pump".
(An inducer is an axial pump stage in front of a main pump. It lets the main pump take in fluid at low inlet pressure.)

| Name in the list | Key | Kind | Layout | Blades |
|---|---|---|---|---|
| Radial Pump | `radial_pump` | pump | radial | 7 |
| Mixed Flow | `mixed_flow` | pump | mixed | 6 |
| Axial Turbine | `axial_turbine` | turbine | axial | 12 |
| Radial-inflow turbine | `radial_turbine` | turbine | radial | 7 |
| Mixed-inflow turbine | `mixed_turbine` | turbine | mixed | 6 |
| Axial pump | `axial_pump` | pump | axial | 6 |
| Manufacturing demo (planar endwall turbine) | `manufacturing_turbine` | turbine | radial | 3 |
| Francis turbine | `francis_turbine` | turbine | mixed | 13 |
| Propeller turbine, fixed blade angle | `propeller_turbine` | turbine | axial | 5 |
| Low-pressure axial fan | `axial_fan` | pump | axial | 8 |
| Pump inducer, no cavitation model | `inducer` | pump | axial | 3 |
| Centrifugal compressor | `centrifugal_compressor` | pump | radial | 7 main blades and 7 splitters |

(A splitter is a shorter blade between two main blades.)
The first seven examples show the geometry only.
Their design point is switched off (`enabled` is false). The page shows no velocity triangles for them until you switch it on.
Their flow values are placeholders (`example_only` is true): 0.02 to 0.055 m3/s, 1500 rpm, water, efficiency 0.9.
In the last five examples, the design point is switched on.

## Conventions

- All lengths are in millimetres. The machine axis is +Z.
- The angle beta is measured from the meridional direction (the direction in the plane that holds the axis and the radius). It is positive towards +theta.
- Positive speed turns the machine towards +theta. So pumps, fans, compressors and inducers have negative beta.
- The edge angles come from the velocity triangles of the tool: metal angle = flow angle minus target (incidence or deviation). The angles between the two edges follow the weights w at the stations u = 0, 0.25, 0.5, 0.75 and 1: LE + (TE - LE) x w.
- Thickness is an engineering choice. It is not a stress result.
- Curves are 4-point Bezier curves of the points [z, r]. (A Bezier curve is a smooth curve that a few control points shape.)

The sections below give the numbers of the five new examples.
"LE" is the leading edge, where the flow meets the blade. "TE" is the trailing edge, where the flow leaves it.
Layers are the spans from hub (the inner wall) to shroud (the outer wall). Three layers are hub, middle and shroud.
"Open area" is the part of the flow area that is not blocked. The design point uses it for the LE and the TE.
"Wrap" is the angle that the blade turns around the axis from LE to TE. "Pitch" is 360 degrees divided by the number of blade sets.

## Francis turbine

Mixed flow, turbine, 13 blades, 3 layers.

- Design point: head 20 m, flow 0.25 m3/s, 1000 rpm, hydraulic efficiency 0.92, no swirl at the exit, open area 0.9 at LE and TE.
- Hub points: (95, 135), (95, 95), (60, 60), (12, 48). Shroud points: (23, 135), (23, 128), (16, 124), (0, 126).
- Maximum thickness: 7.5 mm (hub), 7.0 mm (middle), 6.0 mm (shroud).
- Beta at LE: -16.8 degrees on all layers. Beta at TE: -37.8 (hub), -54.6 (middle), -63.8 (shroud) degrees.
- Wrap: about -48 (hub), -36 (middle), -19 (shroud) degrees. Pitch: 27.7 degrees.
- Check run with the tool code: blade speed at the LE is 14.1 m/s and the swirl speed at the LE is 12.8 m/s. Their product is 180.4 J/kg, which equals efficiency x g x H for 20 m.
- The blade count of 13 is an engineering choice. No source that was read gives a count.
- Look at the shape in the page before you use it. How it looks in the page was not tested.
- Source for the type of machine and the size rules: U.S. Bureau of Reclamation, Engineering Monograph No. 20, "Selecting Hydraulic Reaction Turbines".

## Propeller turbine, fixed blade angle

Axial, turbine, 5 blades, 5 layers (0, 0.25, 0.5, 0.75, 1).

- Design point: head 4 m, flow 0.5 m3/s, 650 rpm, efficiency 0.9, no swirl at the exit, open area 0.95.
- Hub radius 70 mm, shroud radius 200 mm, z from 0 to 70 mm. The hub is 35 % of the shroud diameter.
- Maximum thickness: 14 mm (hub), 8.5 mm (middle), 5 mm (shroud).
- Stacking angles of the five layers: -1.92, 13.17, 19.95, 23.13, 24.84 degrees. The layers are stacked at mid chord.
- Beta at LE: +29.0 (hub), -48.3 (middle), -66.6 (shroud) degrees. Beta at TE: -45.0, -62.6, -70.7 degrees.
- Wrap: about -18, -46 and -53 degrees (hub, middle, shroud). Pitch: 72 degrees.
- The blade angle is fixed. The tool does not model a mechanism that turns the blades.
- The preset uses 5 layers, because 3 layers are too few for this twist.
- Source for the hub size: U.S. Bureau of Reclamation, Engineering Monograph No. 20.

## Centrifugal compressor

Radial, kind pump, 7 main blades and 7 splitters, 3 layers. The design point uses the gas model.

- Gas: air. Inlet total pressure 101325 Pa, inlet total temperature 288.15 K, cp 1005 J/(kg K), gamma 1.4.
  (cp is the specific heat of the gas at constant pressure. Gamma is the ratio of its two specific heats.)
- Mass flow 0.70 kg/s, total pressure ratio 2.0, isentropic efficiency 0.82, 42000 rpm, open area 0.95 at LE and 0.90 at TE.
- Targets: incidence -4 degrees, deviation -13 degrees.
- Hub points: (0, 16), (36, 16), (50, 38), (50, 80). Shroud points: (0, 45), (22, 45), (39.5, 52), (39.5, 80). The exit width is 10.5 mm.
- Maximum thickness: 2.6 mm (hub), 1.8 mm (middle), 1.1 mm (shroud).
- Splitter: pitch fraction 0.5, LE cut 0.3, same angles as the main blade.
- Beta at LE: -27.6 (hub), -45.5 (middle), -55.9 (shroud) degrees. Beta at TE: -41.8 degrees on all layers.
- Wrap: about -74, -73 and -71 degrees (hub, middle, shroud). Pitch: 51.4 degrees.
- Results of the 1-D calculation (run with the tool code): exit blade speed 352 m/s, work 77.35 kJ/kg, total pressure ratio 2.000, exit total temperature 365.1 K, exit Mach number 0.65 (calculated by hand from the speeds that the tool gives).
  The work agrees with the hand formula 1005 x 288.15 x (2^(0.4/1.4) - 1) / 0.82 = 77.35 kJ/kg.
- The mean exit flow angle is -54.8 degrees with the gas model. The incompressible model gives -47.7 degrees. This is why the example uses the gas model.
- The LE throat estimate is 0.979 kg/s. It is above the design flow of 0.70 kg/s. It is an estimate only.
- Deviation: the slip formula of Galvas (see below) with 14 blades gives a slip speed of 47.9 m/s. The metal angle at TE is -41.8 degrees. The deviation is about -12.7 degrees. The preset uses -13.
  The formula counts the splitters as full blades. This is an assumption.
- Source: M. Galvas, NASA TN D-6729 (1972), equation B4. Choking: NASA Glenn Research Center, "Mass Flow Choking". Impeller data for comparison: NASA/TM-2013-216566, Table 1 and Figure 8.

## Low-pressure axial fan

Axial, kind pump, 8 blades, 5 layers.

- Design point: air with density 1.2 kg/m3, flow 1.6 m3/s, 1450 rpm, efficiency 0.8, head 9.9 m of air (a total pressure rise of 116 Pa).
- Hub radius 112.5 mm, z from 0 to 50 mm. Shroud radius 250 mm, z from 8 to 42 mm.
- Maximum thickness: 6.5 mm (hub), 5.5 mm (middle), 4.5 mm (shroud).
- Stacking angles of the five layers: 18.08, 17.95, 16.94, 15.59, 14.09 degrees.
- Beta at LE: -59.1 (hub), -69.6 (middle), -74.9 (shroud) degrees. Beta at TE: -44.3, -66.2, -73.6 degrees.
- Wrap: about -30 degrees. Pitch: 45 degrees.
- The design head was set with the de Haller limit as a guide. (This is a common design limit for the loading of a blade row: the ratio of the exit to the inlet relative speed should not be much below about 0.72. Many designs go outside it.)
  At the hub, the tool gives an inlet relative speed of 19.91 m/s and an exit relative speed of 14.28 m/s: a ratio of 0.72.

## Pump inducer, no cavitation model

Axial, kind pump, 3 blades, 5 layers.

- Design point: water, flow 0.03 m3/s, 2900 rpm, head 4 m, efficiency 0.65 (an assumption), forced vortex swirl law, open area 1.0 at LE and 0.9 at TE.
- Targets: incidence -5 degrees, deviation -3 degrees.
- Hub points: (0, 20), (22, 20), (44, 24), (66, 28). Shroud radius 66 mm, z from 0 to 66 mm.
- Maximum thickness: 5.5 mm (hub), 3.8 mm (middle), 2.4 mm (shroud).
- Beta at LE: -63.3 (hub), -74.5 (middle), -78.1 (shroud) degrees. Beta at TE: -61.8, -71.3, -75.7 degrees.
- Wrap: about -325, -283 and -251 degrees (hub, middle, shroud). Pitch: 120 degrees.
- The tool does not model cavitation. (Cavitation is the formation of vapour bubbles in low-pressure liquid.)
- Source of the design rules: NASA SP-8052, "Liquid Rocket Engine Turbopump Inducers", sections 3.1.2, 3.1.9, 3.1.14 and 3.1.15. The hub to tip ratio is 0.30 and the rule gives 0.2 to 0.4. Three blades are preferred in the source.
- The tool refuses a beta beyond +/-82 degrees. Without the incidence target of -5 degrees the tip beta at the LE would be -83.1 degrees, and the tool would refuse the design.

## What the examples do not show

- They have no hub solid and no shroud solid. For a solid export you must turn on **Hub solid** in step 2. See [Getting started](GETTING_STARTED.md).
- They do not use real machine data. Do not use them as a design.
- See [Known limitations](KNOWN_LIMITATIONS.md) for the limits of the tool.
