# Engineering model

This page describes the geometry rules and the 1-D calculation of TurboBlade Lab 0.1.0.
Back to the [README](../README.md).
Read it with [Known limitations](KNOWN_LIMITATIONS.md).
The equations show what the tool does. They do not predict how a machine performs.

Not tested: use on macOS or Linux.

## 1. Units, signs and axes

- All lengths in the design and in the STEP file are in millimetres.
- The rotor axis is +Z. Positive theta is the right-handed turn from +X to +Y.
- Meridional coordinates are `(z, r)`. (The meridional plane is the plane that holds the axis and the radius.)
- The definition coordinate `u` runs from 0 to 1 along the full hub and shroud curves. The leading edge (LE) and the trailing edge (TE) lie at the cut values (section 4). Without cuts, `u = 0` is the LE and `u = 1` is the TE.
- The span coordinate `v` runs from the hub (0) to the shroud (1).
- The tool does not reverse the geometry when you change the machine kind or the speed.

The signed angle beta is measured from the local meridional direction towards +theta:

```
dtheta/dm = tan(beta) / r
```

Here `m` is the distance along the meridional curve. The page can also show the angle from the tangential direction. This is `90 degrees + beta`.
Velocity triangles always use the signed meridional angle shown in their header.

## 2. Meridional shape and span

- Hub and shroud have 2 to 16 control points `[z, r]`. The curve is a Bezier curve, a natural cubic spline or a piecewise-linear curve.
- At one parameter `u`, the meridional surface is `P(u, v) = (1 - v) H(u) + v S(u)`. This is a linear map between hub and shroud.
  With end gaps, the blade uses only the part of the span between the gaps. With the span method `area`, `v` is the fraction of the annulus area, not of the distance.
  It is not a grid of orthogonal lines. It is not a surface of constant mass flow.
- A geometry screen samples the surface and refuses folds and degenerate cells. The screen is not a proof for the whole surface.
- A design has 2 to 15 layers (spans). The end layers are at 0 and 1. The distance between two layers is at least 0.001.
- Beta, theta, side and thickness arrays use 2 to 31 ordered stations along the chord.
  Angles interpolate with a linear law, a natural cubic law, a shape-preserving law (PCHIP) or one Bezier law.
- The span interpolation is piecewise linear across all layers (`general`, `area`), or it uses the end layers only for the angle law (`endpoints`).

## 3. Blade definition and thickness

- In beta mode, the tool integrates theta along the full curve before it trims the blade. It uses the trapezoid rule on at least 401 points: each step adds `0.5 (tan(beta_a)/r_a + tan(beta_b)/r_b) dm`.
  So a cut does not move the part of the blade that stays. In theta mode, you give theta directly and the tool derives beta.
  A stacking angle that depends on the span is added.
- In direct-sides mode, side 1 has the lower theta and side 2 the higher theta. They are not pressure side and suction side by definition.
  The side separation must be at least 1e-5 and at most 0.5 radians. Splitters are refused in this mode.
- Thickness mode `normal3d` offsets half the thickness along a sampled 3-D normal of the camber surface, towards +theta.
  Thickness mode `tangential` offsets the angle by `+/- t / (2 r)`. Then `t` is an arc thickness, not exactly the distance between the sides.
- The camber point is `x = r cos(theta)`, `y = r sin(theta)`, `z`. The two sides are `camber + n t/2` and `camber - n t/2`, where `n` is the unit normal of the camber surface.
- The optional NACA four-digit thickness law uses the straight meridional chord `c` between the two ends of the full curve. Here `x` is the coordinate `u`, times the optional factor `naca_clip` (0.5 to 1):

```
t(x) = max(0.02 mm, 10 (t/c) c [0.2969 sqrt(x) - 0.1260 x - 0.3516 x^2 + 0.2843 x^3 - 0.1015 x^4])
```

  This is a thickness law only. It is not a full airfoil with camber. It has a minimum thickness of 0.02 mm.

## 4. Cuts, edges and splitters

- LE and TE cut fractions are set at hub and shroud and interpolate along the span. Optional trim profiles use 2 to 15 span positions. At least 10 % of the full definition must stay.
- A square edge keeps its thickness. An elliptical edge adds 13 sampled half-ellipse points. The ellipse is not an exact conic and has no guaranteed smooth join to the sides.
  The tool has no sharp cusp and no cut-off angle.
- An optional bevel cuts one side near the TE along a straight line and leaves a flat end of a given width.
- Up to 6 splitters are possible. Each has a pitch phase, its own LE and TE cuts, a thickness factor and an angle offset.
  A dependent splitter uses the angle and thickness laws of the main blade. An independent splitter has its own laws, for all of them together.
- The local pitch check does not find all overlaps between blades in 3-D. A valid single solid is not proof that the blades do not touch.

## 5. What the panel "Auxiliary information" reports

The panel reports the sampled surface area of one blade. This includes the LE and TE faces and the hub and shroud end faces.
It is not the area of the blade sides only. It is not a throat area for the full row.
The local pitch margin is a first screen of the parameters. It is not a throat calculation.

## 6. How the CAD shapes are built

- Each side surface is one B-spline surface of degree 3 with continuity C2. It goes through all sampled points (interpolation, not a fit within a tolerance). Most example designs use 49 points along the blade and 9 across the span.
  Two options change this: a TE bevel splits one side into two surfaces, and the surface method `ruled` uses straight lines from hub to shroud.
- Both sides use the same parameters, so equal stations on the two sides lie opposite each other. The end faces are ruled surfaces between the edges of the two sides.
  An elliptical edge has no end face of its own: its points are part of the two sides. If all sections are equal and only shifted, the tool makes a straight extrusion instead.
- The tool sews the faces with a tolerance of 1e-6 mm and makes solids. The result is a closed solid body, not a mesh.
- A full row is a group of separate blade solids. It is not a blade fused with a hub.
  The expected number of solids is `Z x (1 + splitters)` for a row and `1 + splitters` for one blade set.
- The flow envelope is revolved about +Z and extended at the inlet and the outlet in the direction of the end of each wall curve, or with the optional passage regions or the runner cone. Spline curves are rebuilt from 81 samples.
- The fluid volume is the envelope minus all blades. The blade cutters are made 12 % longer in span at each end that touches a wall. So the fluid walls do not exactly equal the walls of the separate blade solids.
  The tool refuses a result that is invalid or in pieces.
- For the six export choices, a volume gate compares the fluid volume with a second calculation (envelope volume minus the blade volume inside it). The limit is 1e-3 relative.
- For a STEP file, the tool reads the file back. It checks that the shape is valid, the shells are closed, the volume is above zero and the number of solids is right.
  The volume after the round trip must differ by less than 1e-5 relative.
  These checks do not prove the accuracy of the shape, the quality for manufacture, or the import into another tool.
- The six export choices, the solid bodies and their rules are in [Getting started](GETTING_STARTED.md) and in [Known limitations](KNOWN_LIMITATIONS.md).

## 7. The 1-D design point

The calculation is steady and uses one value of the meridional speed at each edge. It is a first estimate of the velocity triangles.
Symbols: Q is the volume flow (m3/s), n is the speed (rpm, with sign), H is the head (m), eta is the hydraulic efficiency, rho is the density, g is the gravity.

### 7.1 Incompressible fluid (default)

At each edge, the tool revolves the edge curve and calculates the projected flow area:

```
dA(v) = 2 pi r(v) | e_m,z dR/dv - e_m,r dZ/dv | dv
A = integral dA
A_effective = A x open_area_fraction
Cm = Q / A_effective
omega = 2 pi n / 60,  U = omega r
Cu = swirl speed, Wu = Cu - U
alpha = atan2(Cu, Cm),  beta_flow = atan2(Cu - U, Cm)
```

- `Cm` is the meridional speed, `U` the blade speed, `Cu` the swirl speed of the flow in the fixed frame, `W` the speed relative to the blade. The vectors add up as C = U + W.
- For an axial annulus, the area is `pi (r_shroud^2 - r_hub^2)`.
- The open-area fraction is an input. The tool does not calculate blockage or leakage.

The work that the blade gives to the fluid (Euler work) is

```
E = mean_TE(U Cu) - mean_LE(U Cu)
pump:    E = g H / eta
turbine: E = - eta g H
power to the fluid = rho Q E,  torque = rho Q E / omega
```

The mean values use the flow areas as weights. A turbine has negative power because it takes work out of the fluid. This is not the power at the shaft.

The swirl law along the span is a free vortex (`r Cu` constant), a constant `Cu`, or a forced vortex (`Cu / r` constant).
The tool does not solve the radial equilibrium. Only the free vortex gives the same `U Cu` at each span position.

The closures (ways to close the equations):

1. Give the swirl at the LE. The tool solves the swirl at the TE so that the work meets the target.
2. Give the swirl at the TE. The tool solves the swirl at the LE.
3. Give both swirls. The tool reports the head that follows and the difference from the requested head.
4. Take the swirl from the metal angles: `Cu = U + Cm tan(beta_metal + difference)`. The tool reports the head that follows.

Incidence and deviation are always `flow beta - metal beta`. A geometry fit uses `beta_metal = beta_flow - difference`.
The fit works for a main blade without trim, in beta mode, with a closure that does not depend on the metal angles.
The edge stations are the nominal cut planes. They are not the sticking-out ellipse tips. Splitters are not in the triangles.
The model has no slip (in this mode), no cavitation, no loss, no leakage, no radial equilibrium and no unsteady flow.

### 7.2 Perfect gas (optional, pump kind only)

A design can have an optional key `gas`: `{"t01_k": 288.15, "cp_jkgk": 1005.0, "gamma": 1.4}`.
The tool refuses the key for a turbine and for closures other than "prescribe LE swirl" and "manual swirl".
The allowed ranges are 100 to 2000 K for the inlet total temperature, 100 to 20000 J/(kg K) for cp, and 1.01 to 1.7 for gamma.

With `gas`, the fields of the design point have a changed meaning:
`rho_kgm3` is the inlet total density p01 / (R T01). `flow_m3s` is the mass flow divided by that density.
`head_m` is the isentropic total enthalpy rise divided by g. `eta_h` is the isentropic total-to-total efficiency.
Here R = cp (gamma - 1) / gamma.

The tool does this:

1. Euler work: `E = g H / eta = cp T01 (PR^((gamma-1)/gamma) - 1) / eta`, with PR the total pressure ratio.
2. Totals at the exit: `T02 = T01 + E / cp` and `p02 = p01 (1 + g H / (cp T01))^(gamma/(gamma-1))`.
3. At each station, it solves the mass flow `m = rho(T) A Cm` with `T = T0 - (Cm^2 + Cu_rms^2) / (2 cp)`. It takes the subsonic root.
4. It reports the absolute and the relative Mach number from the speeds and the local speed of sound.
5. It refuses the design when the mass flow reaches the choking maximum. (Choking is the state where a flow cannot pass more mass.) The message gives the maximum mass flow.
6. It adds a warning, not a refusal, when the mass flow is above an estimate of the throat at the LE. The throat estimate uses relative totals and the area `2 pi r cos(beta) - Z t`. It is an estimate.

Each station uses one value of the meridional speed, the density and the speed of sound.
The model has no slip (you give the deviation target), no losses by type, no shocks, no diffuser and no off-design point.

Run with the tool code for the compressor example: the work is 77.35 kJ/kg and the hand formula gives the same value. See [Machines](MACHINES.md).

## 8. Blade-to-blade view

The view shows one layer. The layer is a surface of revolution. The tool lays it flat with

```
dm' = dm / r,    dtheta / dm' = tan(beta)
```

The workbench draws `m'` across and theta up. The course draws theta across and `m'` up, as the sheet looks when you unroll it.
With equal scales for theta (in radians) and `m'`, this map keeps angles. It does not keep lengths: a true length is `r` times the drawn length.
The page can also show `m` against theta and `m` against `r theta`. The course "Learn the basics" shows the map step by step.

## 9. Sources

[References](REFERENCES.md) lists every source, the page or equation, and the part of the tool or the step of the course that uses it.

The source closest to the method of this tool is Miller, Oliver, Miller and Tweedt, NASA TM-107262 (1996), "BladeCAD". Two things differ. This tool uses the normal of the 3-D camber surface for the thickness, and it integrates on sampled points.
