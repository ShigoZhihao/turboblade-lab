# References

This document lists the literature behind TurboBlade Lab: the geometry, the CAD surfaces, the 1-D design point and the course "Learn the basics".

- **Read** means: the passage in the column "Place" was read and compared with the statement.
- **Further reading** means: only the catalogue record was checked, not the passage.

A source supports the method. It does not prove that a blade made with this tool performs well. See [Known limitations](KNOWN_LIMITATIONS.md). The equations are in [Engineering model](ENGINEERING_MODEL.md).

`scripts/build_references.js` writes this file from `web/course_refs.js`. Change the data there, not here.

## Where the tool uses them

| Part of the tool | Code | Source and place | What the tool takes from it |
|---|---|---|---|
| Blade-to-blade view: m′ and θ | `web/geometry.js` | [Miller et al. 1996](#bladecad), p. 3, eq. 1–4 | dm′ = dm / r. The map keeps angles. |
| Blade angle β and wrap angle θ | `web/geometry.js, turboblade/blade_core.py` | [Miller et al. 1996](#bladecad), p. 4, eq. 5 | tan β = r dθ / dm, integrated along the channel. |
| Blade thickness | `web/geometry.js, turboblade/blade_core.py` | [Miller et al. 1996](#bladecad), p. 4–5, Fig. 9 | Half the thickness on each side of the mean line, at a right angle to it. This tool uses the normal of the 3-D camber surface. |
|  |  | [Jacobs et al. 1933](#naca460), description of the airfoils | The four-digit thickness law, an option. |
| Curves between the given values | `web/geometry.js, turboblade/blade_core.py` | [Fritsch and Butland 1984](#butland) (further reading) | The shape-preserving curve (PCHIP). |
|  |  | [de Boor 1978](#deboor) (further reading) | The cubic spline. |
|  |  | [Farin 2002](#farin) (further reading) | The Bezier curves of hub and shroud. |
| CAD blade: smooth surfaces and closed solid | `turboblade/blade_core.py` | [Open CASCADE Technology](#occt-surface), Interpolate | A B-spline surface through the grid of points, degree 3, continuity C2. |
|  |  | [Open CASCADE Technology](#occt-ruled), Face | The end faces. |
|  |  | [Open CASCADE Technology](#occt-sewing), constructor | The faces joined to one closed shell. |
|  |  | [Open CASCADE Technology](#occt-step) (further reading) | The STEP file. |
| 1-D design point | `web/hydraulics.js, turboblade/hydraulics.py` | [Glassman 1972](#sp290a), p. 23–28, eq. 2-1 to 2-24 | Velocity triangles and the Euler equation. |
|  |  | [Brennen 1994](#brennen), p. 33–35, eq. 2.32 to 2.34 | The same for a pump. |
|  |  | [NASA Glenn Research Center](#choking), web page | The largest mass flow of a gas in a section. |
| Example machines | `turboblade/presets.json` | [U.S. Bureau of Reclamation 1976](#em20), p. 13–15 | Speed and size of the Francis and propeller examples. |
|  |  | [Galvas 1972](#galvas), p. 24, eq. B4 | Slip of the compressor example. |
|  |  | [Kulkarni et al. 2013](#cc3), Table 1 and Fig. 8 (further reading) | Data of a real impeller, to compare with the compressor example. |
|  |  | [Jakobsen and Keller 1971](#sp8052), sections 3.1.2, 3.1.9, 3.1.14 and 3.1.15 | Rules for the inducer example. |

## Where the course uses them

### Chapter 1: Which machine fits the job?

| Step | Source and place | What it supports |
|---|---|---|
| 1.1 Start with the job | [Brennen 1994](#brennen), p. 27–28 | The job of a pump: a speed, a flow rate Q and a head H. The head is the rise of the total pressure divided by ρg, so it is a length. |
|  | [NASA 1973](#sp8109), p. 6 | An example of one head in a light liquid: 200 000 ft of liquid hydrogen are only about 7000 psi. |
| 1.2 One number for the shape | [Brennen 1994](#brennen), p. 28–32, eq. 2.22, Fig. 2.6 and 2.8 | The specific speed, the chart from the number to the form of the machine, and the best efficiency near N = 1. The ranges in this course are read from Fig. 2.6, and changed to rpm, m³/s and m. |
|  | [NASA 1973](#sp8109), p. 9, Fig. 3 | A chart of specific speed and specific diameter for real pumps, with lines of equal efficiency. |
| 1.3 Why does the shape change? | [Brennen 1994](#brennen), p. 28–32, eq. 2.22, Fig. 2.6 and 2.8 | The specific speed, the chart from the number to the form of the machine, and the best efficiency near N = 1. The ranges in this course are read from Fig. 2.6, and changed to rpm, m³/s and m. |
|  | [NASA 1973](#sp8109), p. 9, Fig. 3 | A chart of specific speed and specific diameter for real pumps, with lines of equal efficiency. |
| 1.4 The same question for a water turbine | [U.S. Bureau of Reclamation 1976](#em20), p. 13–15, Fig. 11 | A high head goes with a low specific speed. Real plants with Francis and propeller turbines in one chart. Its specific speed is made from the power, so its numbers are not n_q. |
|  | [Brennen 1994](#brennen), p. 30, Fig. 2.6 | The ranges of the Pelton, Francis and Kaplan turbines. |

### Chapter 2: How big does it get?

| Step | Source and place | What it supports |
|---|---|---|
| 2.1 The rim speed gives the head | [Brennen 1994](#brennen), p. 27, eq. 2.16; p. 31, Fig. 2.7 | ψ = gH / U². It falls from radial to axial pumps. |
|  | [NASA 1973](#sp8109), p. 28 | Values of centrifugal pumps: about 0.35 to more than 0.70. Low values go with 3 to 5 blades, high values with 20 to 60. |
| 2.2 Turn faster, build smaller | [Brennen 1994](#brennen), p. 16–18 | Two limits of the speed. The stress grows with the square of the speed. The cavitation number falls with the square of the blade speed at the inlet tip. |
|  | [U.S. Bureau of Reclamation 1976](#em20), p. 13 | The limits of a water turbine, and why a fast turbine must sit lower. |
| 2.3 How wide is the inlet? | [NASA 1973](#sp8109), p. 27 | A larger inlet resists cavitation better, and costs efficiency. |
|  | [Jakobsen and Keller 1971](#sp8052), p. 12 and 50, eq. 5–8 | The inlet diameter for the best suction. It is another aim than the smallest W, the rule of this course. |
|  | [Brennen 1994](#brennen), p. 31, Fig. 2.7; p. 62–64, Fig. 4.3 | Charts of the ratio of inlet to outlet radius against the specific speed. For the pump of this course they give an eye about 20 % larger than the rule of the smallest W. |
| 2.4 How wide is the outlet? | [Brennen 1994](#brennen), p. 27, eq. 2.17 | φ = Q / (A U), the flow without units. |
|  | [NASA 1973](#sp8109), p. 28 | Values of centrifugal pumps: about 0.05 to 0.30. |

### Chapter 3: What is the side view of the machine?

| Step | Source and place | What it supports |
|---|---|---|
| 3.1 Swing every point into one plane | [Johnsen and Bullock 1965](#sp36), p. 59 and 89 | The meridional plane goes through the axis. The flow lines are projected into it, and only changes along the axis and the radius remain. |
|  | [Brennen 1994](#brennen), p. 21, Fig. 2.1; p. 23, Fig. 2.2, upper half | The side cut of a pump rotor. Brennen uses the name "meridional surface" for the rolled-out stream surface, which this course calls the blade-to-blade view. |
| 3.2 What the side view does not show | [Johnsen and Bullock 1965](#sp36), p. 59 and 89 | The meridional plane goes through the axis. The flow lines are projected into it, and only changes along the axis and the radius remain. |
|  | [Brennen 1994](#brennen), p. 21, Fig. 2.1; p. 23, Fig. 2.2, upper half | The side cut of a pump rotor. Brennen uses the name "meridional surface" for the rolled-out stream surface, which this course calls the blade-to-blade view. |
| 3.3 Two curves draw the walls | [Farin 2002](#farin) (further reading) | Bezier curves and the de Casteljau algorithm. |
|  | [Miller et al. 1996](#bladecad), p. 5 | Uses curves in the r-z plane with control points that the user can move. |
| 3.4 The same flow crosses every section | [Brennen 1994](#brennen), p. 28, eq. 2.19 and 2.20 | The flow through a ring is 2πr Cm dn. With one speed in the whole section this gives Cm = Q / A. |

### Chapter 4: Two observers, two speeds

| Step | Source and place | What it supports |
|---|---|---|
| 4.1 One drop, two observers | [Glassman 1972](#sp290a), p. 23–25, eq. 2-1 to 2-6 | Absolute speed, relative speed and blade speed, and the triangle that they make. |
|  | [Johnsen and Bullock 1965](#sp36), p. 56, eq. 38 | Why we look from the rotor: a person who stands still cannot follow a stream tube through it. |
| 4.2 C = U + W | [Glassman 1972](#sp290a), p. 23–25, eq. 2-1 to 2-6 | Absolute speed, relative speed and blade speed, and the triangle that they make. |
|  | [Johnsen and Bullock 1965](#sp36), p. 56, eq. 38 | Why we look from the rotor: a person who stands still cannot follow a stream tube through it. |
| 4.3 The triangle at the inlet | [Johnsen and Bullock 1965](#sp36), p. 89, Fig. 66 | Triangles at the entrance and at the exit, at several radii. |
|  | [Brennen 1994](#brennen), p. 22–23, eq. 2.1 to 2.4 | The triangles of a pump rotor. Here β is counted from the direction around the axis. |
| 4.4 The triangle at the outlet | [Johnsen and Bullock 1965](#sp36), p. 89, Fig. 66 | Triangles at the entrance and at the exit, at several radii. |
|  | [Brennen 1994](#brennen), p. 22–23, eq. 2.1 to 2.4 | The triangles of a pump rotor. Here β is counted from the direction around the axis. |
| 4.5 Two ways to count an angle | [Johnsen and Bullock 1965](#sp36), p. 54 | Counts from the axial direction, as this tool does for axial machines. |
|  | [Brennen 1994](#brennen), p. 21–23 | Counts the blade angle from the direction around the axis. |

### Chapter 5: Where does the blade-to-blade view come from?

| Step | Source and place | What it supports |
|---|---|---|
| 5.1 Start with the real machine | [Johnsen and Bullock 1965](#sp36), p. 88 | The flow is studied on the opened-out blade profiles. They come from the cut of the blades with flow surfaces of revolution. |
|  | [MIT OpenCourseWare 2004](#mit9), velocity-triangle section | Cuts a compressor at one radius and unwraps the cut around the axis. |
|  | [Katsanis 1965](#katsanis), summary | A blade-to-blade surface can be taken as a surface of revolution made by one line of the side cut. |
| 5.2 Choose one sheet of flow | [Wu 1952](#wu), p. 17 | The real sheet between the blades (the S1 surface) can twist. In most cases it stays near a surface of revolution. The twist can be large in radial and mixed-flow machines. |
|  | [Miller et al. 1996](#bladecad), p. 2–3, Fig. 3 | A line in the r-z plane, turned about the axis, gives the sheet on which a blade section is designed. |
| 5.3 The sheet cuts every blade | [Johnsen and Bullock 1965](#sp36), p. 88 | The flow is studied on the opened-out blade profiles. They come from the cut of the blades with flow surfaces of revolution. |
|  | [MIT OpenCourseWare 2004](#mit9), velocity-triangle section | Cuts a compressor at one radius and unwraps the cut around the axis. |
|  | [Katsanis 1965](#katsanis), summary | A blade-to-blade surface can be taken as a surface of revolution made by one line of the side cut. |
| 5.4 Cut the sheet open and lay it flat | [Miller et al. 1996](#bladecad), p. 3, eq. 1–4 | Defines dm′ = dm/r. The step from the sheet to the (m′, θ) plane keeps angles. The (m, rθ) plane keeps lengths. |
|  | [Fűzy 1962](#fuzy), p. 301, eq. 1–2 | An older form of the same map: a surface of revolution becomes a flat row of blades. |
| 5.5 One point in every picture | [Johnsen and Bullock 1965](#sp36), p. 88 | The flow is studied on the opened-out blade profiles. They come from the cut of the blades with flow surfaces of revolution. |
|  | [MIT OpenCourseWare 2004](#mit9), velocity-triangle section | Cuts a compressor at one radius and unwraps the cut around the axis. |
|  | [Katsanis 1965](#katsanis), summary | A blade-to-blade surface can be taken as a surface of revolution made by one line of the side cut. |
|  | [Miller et al. 1996](#bladecad), p. 3, eq. 1–4 | Defines dm′ = dm/r. The step from the sheet to the (m′, θ) plane keeps angles. The (m, rθ) plane keeps lengths. |
|  | [Fűzy 1962](#fuzy), p. 301, eq. 1–2 | An older form of the same map: a surface of revolution becomes a flat row of blades. |
| 5.6 A map, not a photo | [Miller et al. 1996](#bladecad), p. 3, eq. 1–4 | Defines dm′ = dm/r. The step from the sheet to the (m′, θ) plane keeps angles. The (m, rθ) plane keeps lengths. |
|  | [Fűzy 1962](#fuzy), p. 301, eq. 1–2 | An older form of the same map: a surface of revolution becomes a flat row of blades. |
|  | [Snyder 1987](#snyder), p. 4 | A conformal map shows the local angles correctly. A large area changes its shape, a small one keeps it. The Mercator projection is conformal. |

### Chapter 6: How does a blade do work?

| Step | Source and place | What it supports |
|---|---|---|
| 6.1 The blade gives the liquid a turn | [Brennen 1994](#brennen), p. 33–35, eq. 2.32 to 2.34 | The work and the torque of a pump rotor from the change of r Cu. |
|  | [Glassman 1972](#sp290a), p. 25–26, eq. 2-7 to 2-14 | The same equation for a turbine, step by step from the torque. |
| 6.2 Lean the blade back: less head | [Brennen 1994](#brennen), p. 33–35, eq. 2.32 to 2.34 | The work and the torque of a pump rotor from the change of r Cu. |
|  | [Glassman 1972](#sp290a), p. 25–26, eq. 2-7 to 2-14 | The same equation for a turbine, step by step from the torque. |
| 6.3 Change the flow, keep the rotor | [Brennen 1994](#brennen), p. 35, eq. 2.33 | The ideal head is a straight line against the flow. Its slope comes from the outlet blade angle. |
|  | [NPTEL](#nptel), lecture 35 | Backward, radial and forward blades and their lines. |
| 6.4 Where the pressure comes from | [Glassman 1972](#sp290a), p. 27–28 and 32–33, eq. 2-15 to 2-24 and 2-39 | The Euler work as three parts, and the degree of reaction. |
|  | [Brennen 1994](#brennen), p. 34, eq. 2.30 | The pressure rise in the turning rotor, with the part from the way outward. |
| 6.5 The same equation, backward | [Brennen 1994](#brennen), p. 33–35, eq. 2.32 to 2.34 | The work and the torque of a pump rotor from the change of r Cu. |
|  | [Glassman 1972](#sp290a), p. 25–26, eq. 2-7 to 2-14 | The same equation for a turbine, step by step from the torque. |

### Chapter 7: How do we choose the blade angles?

| Step | Source and place | What it supports |
|---|---|---|
| 7.1 The blade should point into the flow | [Johnsen and Bullock 1965](#sp36), p. 94 and 189, Fig. 127 | The definition, and the loss against the incidence: small in a middle range, larger on both sides. |
|  | [Brennen 1994](#brennen), p. 22, eq. 2.1 | The same angle for a pump. |
| 7.2 Why blades are twisted | [Johnsen and Bullock 1965](#sp36), p. 57 and 89, Fig. 66 | Triangles at several radii, and the free vortex: r Cu is the same from hub to tip. |
| 7.3 The liquid does not follow the blade to the end | [Galvas 1972](#galvas), p. 24, eq. B4 and B9 | The formula of this course, √(cos β₂) / Z^0.7 as a part of U₂. The report takes it from Wiesner (1967). |
|  | [Brennen 1994](#brennen), p. 22–24 and 49–51 | What slip is, and where it comes from: the liquid turns back in each channel. |
|  | [Johnsen and Bullock 1965](#sp36), p. 94 and 210 | Deviation, the same thing in axial rows, with the rule of Carter. |
| 7.4 From the inlet angle to the outlet angle | [NASA 1973](#sp8109), p. 27–31 | The designer changes the angle along the blade and the number of blades until the speeds on the blade surface stay inside limits. |

### Chapter 8: From a few numbers to a solid blade

| Step | Source and place | What it supports |
|---|---|---|
| 8.1 Two curves make the channel | [Farin 2002](#farin) (further reading) | Bezier curves and the de Casteljau algorithm. |
|  | [Miller et al. 1996](#bladecad), p. 5 | Uses curves in the r-z plane with control points that the user can move. |
| 8.2 β: which way the blade leans | [Miller et al. 1996](#bladecad), p. 4, eq. 5 | tan of the blade angle = r dθ / dm. The angle is measured from the direction along the channel, as in this tool. |
|  | [Johnsen and Bullock 1965](#sp36), p. 54 | Measures the angles of axial machines from the axial direction. |
|  | [Miloş 2008](#milos), p. 215, eq. 6 | Measures β from the direction around the axis. The formula then has tan β below the line. |
| 8.3 Many small steps of β make θ | [Miller et al. 1996](#bladecad), p. 4 | The angle along the blade can be given, and then integrated to get the points of the mean line. |
|  | [Miloş 2008](#milos), p. 215, eq. 6 | The wrap angle as an integral along the channel, with the radius below the line. |
| 8.4 Put the points into space | [Miller et al. 1996](#bladecad), p. 2–5 | Sections on several sheets, put into space (r, z, θ), define the 3-D blade. |
| 8.5 Give the skeleton a body | [Miller et al. 1996](#bladecad), p. 4–5, Fig. 9 | Puts +t/2 and −t/2 on the normals of the mean line. It works on each sheet; this tool uses the normal of the 3-D camber surface. |
|  | [Jacobs et al. 1933](#naca460), description of the airfoils | Also measures the thickness at a right angle to the mean line. Source of the NACA four-digit thickness law, an option in this tool. |
| 8.6 Smooth surface, not a mesh | [de Boor 1978](#deboor) (further reading) | Cubic splines. |
|  | [Fritsch and Butland 1984](#butland) (further reading) | The rule for the shape-preserving curve (PCHIP), the choice of this example between the values that you type. |
|  | [Open CASCADE Technology](#occt-surface), Interpolate | The kernel function that this tool calls: a surface through a grid of points, degree 3, continuity C2. |
|  | [Miller et al. 1996](#bladecad), abstract | Also gives the finished blade as a B-spline surface. |
|  | [Piegl and Tiller 1997](#piegl) (further reading) | B-spline curves and surfaces. |
| 8.7 Close the box and copy it | [Open CASCADE Technology](#occt-ruled), Face | The kernel function for the end faces: a ruled surface between two edges. |
|  | [Open CASCADE Technology](#occt-sewing), constructor | The kernel function that joins faces along their edges within a tolerance. This tool uses 10⁻⁶ mm. |
|  | [Open CASCADE Technology](#occt-step) (further reading) | How the kernel writes and reads STEP files. |

### Chapter 9: How many blades, and how thick?

| Step | Source and place | What it supports |
|---|---|---|
| 9.1 Few blades or many | [Galvas 1972](#galvas), p. 24, eq. B5 | A rule for the number of blades of a radial wheel, from the two diameters and the mean blade angle. |
|  | [Brennen 1994](#brennen), p. 26, eq. 2.10; p. 44–45, Fig. 3.4; p. 50 | Solidity, how well few blades guide the flow, and usual blade numbers of radial pumps. |
|  | [NASA 1973](#sp8109), p. 29–30, Fig. 16; p. 67 | A chart for the smallest number of blades of a pump rotor, and 4 to 8 blades at the inlet. |
| 9.2 How hard each blade works | [Galvas 1972](#galvas), p. 7 | A study of radial compressors keeps W₂ / W₁ at 0.7. A low value can make the flow leave the blade. |
|  | [Johnsen and Bullock 1965](#sp36), p. 71, eq. 54; p. 85 and 204 | The diffusion factor of axial compressors, and the values where the loss rises. |
|  | [Glassman 1973](#sp290b), chapter 4, p. 4 and 13 | The Zweifel number for turbines: the smallest loss is near 0.8. |
|  | [MIT OpenCourseWare 2012](#mit28), p. 1–2 | The same rule in a lecture, with the range 0.8 to 1.0. |
| 9.3 Thick blades close the channel | [NASA 1973](#sp8109), p. 67 | Keep more than 80 % of the ring open at the inlet, and more than 85 % at the outlet. |
|  | [Glassman 1973](#sp290b), chapter 4, p. 18–19 | What a thick trailing edge does to the flow of a turbine. |
| 9.4 The narrowest gap between two blades | [Glassman 1973](#sp290b), chapter 4, p. 19–20, eq. 4-28 and 4-29 | The smallest opening o and the distance s between two turbine blades give the outlet angle. |

### Chapter 10: All together: design one pump

| Step | Source and place | What it supports |
|---|---|---|
| 10.1 Start with the job | [Johnsen and Bullock 1965](#sp36), p. 89–90 | Side view and blade-to-blade view as the two halves of the design. The result is a series of compromises, with trial and error. |
|  | [NASA 1973](#sp8109), p. 67 | First a one-dimensional analysis, then a quasi-three-dimensional one. |
|  | [Glassman 1973](#sp290b), chapter 4, p. 1 | The order: requirements, velocity diagrams, blades. |
| 10.2 Choose the size of the wheel | [Brennen 1994](#brennen), p. 27, eq. 2.16; p. 31, Fig. 2.7 | ψ = gH / U². It falls from radial to axial pumps. |
|  | [NASA 1973](#sp8109), p. 28 | Values of centrifugal pumps: about 0.35 to more than 0.70. Low values go with 3 to 5 blades, high values with 20 to 60. |
|  | [Brennen 1994](#brennen), p. 27, eq. 2.17 | φ = Q / (A U), the flow without units. |
|  | [NASA 1973](#sp8109), p. 28 | Values of centrifugal pumps: about 0.05 to 0.30. |
| 10.3 Choose the blades | [Galvas 1972](#galvas), p. 24, eq. B4 and B9 | The formula of this course, √(cos β₂) / Z^0.7 as a part of U₂. The report takes it from Wiesner (1967). |
|  | [Brennen 1994](#brennen), p. 22–24 and 49–51 | What slip is, and where it comes from: the liquid turns back in each channel. |
|  | [Johnsen and Bullock 1965](#sp36), p. 94 and 210 | Deviation, the same thing in axial rows, with the rule of Carter. |
|  | [Galvas 1972](#galvas), p. 24, eq. B5 | A rule for the number of blades of a radial wheel, from the two diameters and the mean blade angle. |
|  | [Brennen 1994](#brennen), p. 26, eq. 2.10; p. 44–45, Fig. 3.4; p. 50 | Solidity, how well few blades guide the flow, and usual blade numbers of radial pumps. |
|  | [NASA 1973](#sp8109), p. 29–30, Fig. 16; p. 67 | A chart for the smallest number of blades of a pump rotor, and 4 to 8 blades at the inlet. |
| 10.4 Judge the design | [Galvas 1972](#galvas), p. 7 | A study of radial compressors keeps W₂ / W₁ at 0.7. A low value can make the flow leave the blade. |
|  | [Johnsen and Bullock 1965](#sp36), p. 71, eq. 54; p. 85 and 204 | The diffusion factor of axial compressors, and the values where the loss rises. |
|  | [Glassman 1973](#sp290b), chapter 4, p. 4 and 13 | The Zweifel number for turbines: the smallest loss is near 0.8. |
|  | [MIT OpenCourseWare 2012](#mit28), p. 1–2 | The same rule in a lecture, with the range 0.8 to 1.0. |
|  | [Johnsen and Bullock 1965](#sp36), p. 89–90 | Side view and blade-to-blade view as the two halves of the design. The result is a series of compromises, with trial and error. |
|  | [NASA 1973](#sp8109), p. 67 | First a one-dimensional analysis, then a quasi-three-dimensional one. |
|  | [Glassman 1973](#sp290b), chapter 4, p. 1 | The order: requirements, velocity diagrams, blades. |
| 10.5 Go back and repair | [Johnsen and Bullock 1965](#sp36), p. 89–90 | Side view and blade-to-blade view as the two halves of the design. The result is a series of compromises, with trial and error. |
|  | [NASA 1973](#sp8109), p. 67 | First a one-dimensional analysis, then a quasi-three-dimensional one. |
|  | [Glassman 1973](#sp290b), chapter 4, p. 1 | The order: requirements, velocity diagrams, blades. |
|  | [Johnsen and Bullock 1965](#sp36), p. 88–89 | What simple methods miss: the walls, and the full three-dimensional flow. |

## Full list

### Read

- <a id="brennen"></a>Brennen, C. E. (1994) [Hydrodynamics of Pumps](https://authors.library.caltech.edu/records/7s8vf-f2357). Concepts ETI and Oxford University Press, free copy at Caltech.
- <a id="fuzy"></a>Fűzy, O. (1962) [Design of Mixed Flow Impeller](https://pp.bme.hu/me/article/view/6354). Periodica Polytechnica Mechanical Engineering 6(4).
- <a id="galvas"></a>Galvas, M. R. (1972) [Analytical Correlation of Centrifugal Compressor Design Geometry for Maximum Efficiency with Specific Speed](https://ntrs.nasa.gov/citations/19720011352). NASA TN D-6729.
- <a id="sp290a"></a>Glassman, A. J. (editor) (1972). [Turbine Design and Application, Volume 1](https://ntrs.nasa.gov/citations/19720019035). NASA SP-290.
- <a id="sp290b"></a>Glassman, A. J. (editor) (1973). [Turbine Design and Application, Volume 2](https://ntrs.nasa.gov/citations/19740025363). NASA SP-290.
- <a id="naca460"></a>Jacobs, E. N., Ward, K. E. and Pinkerton, R. M. (1933) [The Characteristics of 78 Related Airfoil Sections from Tests in the Variable-Density Wind Tunnel](https://ntrs.nasa.gov/citations/19930091108). NACA Report 460.
- <a id="sp8052"></a>Jakobsen, J. K. and Keller, R. B., Jr. (1971) [Liquid Rocket Engine Turbopump Inducers](https://ntrs.nasa.gov/citations/19710025474). NASA SP-8052.
- <a id="sp36"></a>Johnsen, I. A. and Bullock, R. O. (editors) (1965). [Aerodynamic Design of Axial-Flow Compressors](https://ntrs.nasa.gov/citations/19650013744). NASA SP-36.
- <a id="katsanis"></a>Katsanis, T. (1965) [Use of Arbitrary Quasi-Orthogonals for Calculating Flow Distribution on a Blade-to-Blade Surface in a Turbomachine](https://ntrs.nasa.gov/citations/19650013567). NASA TN D-2809.
- <a id="bladecad"></a>Miller, P. L., Oliver, J. H., Miller, D. P. and Tweedt, D. L. (1996) [BladeCAD: An Interactive Geometric Design Tool for Turbomachinery Blades](https://ntrs.nasa.gov/citations/19960047133). NASA TM-107262.
- <a id="milos"></a>Miloş, T. (2008) [CAD Procedure for Blade Design of Centrifugal Pump Impeller Using Conformal Mapping Method](https://scientificbulletin.upb.ro/static/pdfs/rez61836.pdf). U.P.B. Scientific Bulletin, Series D, 70(4).
- <a id="mit9"></a>MIT OpenCourseWare (2004). [Energy Exchange with Moving Blades](https://www.ocw.mit.edu/ans7870/16/16.unified/propulsionS04/UnifiedPropulsion9/UnifiedPropulsion9.htm). Unified Engineering, course notes.
- <a id="mit28"></a>MIT OpenCourseWare (2012). [Turbine Solidity, Mass Flow Limits, Blade Temperature](https://ocw.mit.edu/courses/16-50-introduction-to-propulsion-systems-spring-2012/4db3ae647c1a02a727a6048c3f895507_MIT16_50S12_lec28.pdf). 16.50 Introduction to Propulsion Systems, lecture 28.
- <a id="sp8109"></a>NASA (1973). [Liquid Rocket Engine Centrifugal Flow Turbopumps](https://ntrs.nasa.gov/citations/19740020848). NASA SP-8109.
- <a id="choking"></a>NASA Glenn Research Center. [Mass Flow Choking](https://www.grc.nasa.gov/www/k-12/airplane/mflchk.html). Beginner's Guide to Aeronautics.
- <a id="nptel"></a>NPTEL. [Fluid Machinery, lectures 34 and 35](https://archive.nptel.ac.in/content/storage2/courses/112104117/chapter_8/8_6.html). Indian Institutes of Technology, course 112104117.
- <a id="occt-surface"></a>Open CASCADE Technology. [GeomAPI_PointsToBSplineSurface](https://occt3d.com/dev/doc/refman/html/class_geom_a_p_i___points_to_b_spline_surface.html). Reference manual of the CAD kernel.
- <a id="occt-ruled"></a>Open CASCADE Technology. [BRepFill](https://occt3d.com/dev/doc/refman/html/class_b_rep_fill.html). Reference manual of the CAD kernel.
- <a id="occt-sewing"></a>Open CASCADE Technology. [BRepBuilderAPI_Sewing](https://occt3d.com/dev/doc/refman/html/class_b_rep_builder_a_p_i___sewing.html). Reference manual of the CAD kernel.
- <a id="snyder"></a>Snyder, J. P. (1987) [Map Projections: A Working Manual](https://doi.org/10.3133/pp1395). U.S. Geological Survey Professional Paper 1395.
- <a id="em20"></a>U.S. Bureau of Reclamation (1976). [Selecting Hydraulic Reaction Turbines](https://www.usbr.gov/tsc/techreferences/hydraulics_lab/pubs/EM/EM20.pdf). Engineering Monograph No. 20.
- <a id="wu"></a>Wu, C.-H. (1952) [A General Theory of Three-Dimensional Flow in Subsonic and Supersonic Turbomachines of Axial-, Radial-, and Mixed-Flow Types](https://ntrs.nasa.gov/citations/19930083325). NACA TN 2604.

### Further reading

- <a id="deboor"></a>de Boor, C. (1978) [A Practical Guide to Splines](https://doi.org/10.1007/978-1-4612-6333-3). Springer.
- <a id="farin"></a>Farin, G. (2002) [Curves and Surfaces for CAGD: A Practical Guide, 5th edition](https://farinhansford.com/books/cagd/toc.html). Morgan Kaufmann.
- <a id="butland"></a>Fritsch, F. N. and Butland, J. (1984) [A Method for Constructing Local Monotone Piecewise Cubic Interpolants](https://doi.org/10.1137/0905021). SIAM Journal on Scientific and Statistical Computing 5(2), 300–304.
- <a id="cc3"></a>Kulkarni, S.; Beach, T. A.; Skoch, G. J. (2013) [Computational Study of the CC3 Impeller and Vaneless Diffuser Experiment](https://ntrs.nasa.gov/citations/20140009583). NASA/TM-2013-216566.
- <a id="occt-step"></a>Open CASCADE Technology. [STEP Translator](https://occt3d.com/dev/doc/overview/html/occt_user_guides__step.html). User guide of the CAD kernel.
- <a id="piegl"></a>Piegl, L. and Tiller, W. (1997) [The NURBS Book, 2nd edition](https://doi.org/10.1007/978-3-642-59223-2). Springer.
