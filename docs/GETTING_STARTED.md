# Getting started

This page takes you from a new computer to your first STEP file.
The first start downloads packages, so it needs a network connection.
Back to the [README](../README.md).

Tested platform for 0.1.0: Windows 11.
macOS and Linux are not tested for 0.1.0.

## 1. Install Python

TurboBlade Lab needs Python 3.11, 3.12 or 3.13.
(Python is the programming language the tool is written in. You do not write any Python.)
Other versions are refused by the start script.
If your newest Python is above 3.13, also install Python 3.11, 3.12 or 3.13.
Install Python from the official Python website.
The start script `start_windows.cmd` uses the `py` launcher to find Python. It tries Python 3.12, then 3.13, then 3.11.
The launcher can print "No suitable Python runtime found" for a version that is not installed. The script then tries the next version.

## 2. Get the files

On the GitHub page of TurboBlade Lab, click **Code**, then **Download ZIP**. Unzip the file on your computer.
If you use git, you can clone the repository instead.
Use a folder with a short path that you can write to.
Do not use a network drive.

## 3. Start the program

On Windows, double-click `start_windows.cmd` in the TurboBlade Lab folder.
The script does these things in order:

1. It creates a private Python environment in the folder `.venv`.
   (A private environment keeps the packages of this tool apart from other Python programs.)
2. It checks that the Python version is 3.11 to 3.13.
3. It installs the packages listed in `requirements.txt`. It does this only on the first run.
   This step needs a network connection and can take several minutes.
4. It starts the program and opens your web browser.

If the script fails, it prints a message and waits. Read the message above the prompt.
If the message says that Python 3.11-3.13 is required, install one of these versions and run the script again.
If your company limits which packages you may install, ask for an approved Python environment.

On macOS and Linux, the same steps are in `start_macos_linux.sh`. Run it with `sh start_macos_linux.sh`.
This script is not tested for 0.1.0.

### Start by hand

You can run the same steps yourself. In a terminal, go to the TurboBlade Lab folder and run:

```
py -3.11 -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
.venv\Scripts\python.exe app.py
```

Replace `3.11` with the Python version you installed.
The last command starts the program and opens the browser.
Add `--no-browser` to start the program without opening the browser.

## 4. Open the page

The program serves the page at `http://127.0.0.1:8765`.
The address `127.0.0.1` means your own computer. Other computers cannot reach the page.
If the browser did not open, type the address in the address bar.
Keep the terminal window open while you work. Close it to stop the program.

The page shows a badge with the text "CAD engine" and the version.
This badge means the CAD part of the program is connected. You need it to write STEP files.
If the badge says "Offline editor", the page was opened as a plain file.
Start the program with the steps above and use the address `http://127.0.0.1:8765`.

## 5. Open the example "Centrifugal compressor"

The left column of the page is the list **Design steps**. It has 7 steps:
Design point, Meridional shape, Blade angle, Thickness, Blade count, Check, Export.
The panel next to this list shows the open step. It has the buttons **Back** and **Next**.
Step 1 is open when the page starts.

1. In step 1, **Design point**, find the list **Start from example**.
2. Choose **Centrifugal compressor**.

The page loads the example. The example has 7 blade sets and a design speed of 42000 rpm.
Each blade set has one main blade and one splitter. (A splitter is a shorter blade between two main blades.) So the example has 14 blades.
(Source: `turboblade/presets.json`, entry `centrifugal_compressor`.)

## 6. Look at the velocity triangles

The pane **Velocity triangles** shows two small drawings, one for the leading edge and one for the trailing edge.
(The leading edge is where the flow meets the blade. The trailing edge is where the flow leaves it.)
Each drawing shows three arrows. They are the blade speed U, the speed of the flow in the rotating blade W, and the speed of the flow seen from outside C. The arrows add up as C = U + W.
A grey dashed line shows the direction of the blade metal.
The two drawings use the same scale. You can compare them directly.

The velocity triangles come from the numbers in step 1: inlet total pressure, inlet total temperature, mass flow, total pressure ratio, isentropic efficiency, cp, gamma and speed.
(This example is a gas design, so it has no head field. cp is the specific heat of the gas. gamma is the ratio of its two specific heats.)
Change a number and the triangles change at once.
Use the buttons **Back** and **Next** at the bottom of the panel to go through the other steps.
Step 6, **Check**, runs a quick screen of the geometry.
The screen finds only some problems. A pass does not prove the blade is good. See [Known limitations](KNOWN_LIMITATIONS.md).

## 7. Export a STEP file

1. Open step 7, **Export**.
2. Find the block **CAD export**. It is a table of choices.
   The rows are **Periodic** and **Full 360**.
   The columns are **Fluid**, **Solid** and **Fluid and solid**.
3. Click one cell to choose it. A short text below the table says what the choice writes.
   When the page starts, the cell **Periodic**, **Fluid** is chosen. This choice needs no hub solid, so you can use it for your first try.
4. Click **Preview** if you want to see the shape first. Click **Back to design view** to return.
5. Click **Export STEP**.

The six choices are:

| Row and column | Internal name | What the STEP file holds |
|---|---|---|
| Periodic, Fluid | `periodic_fluid` | The fluid of one blade passage (360 degrees divided by the blade count). One body. |
| Periodic, Solid | `periodic_solid` | One passage of the runner solid: blade, fillets, and the matching part of the hub body and shroud band. One body. |
| Periodic, Fluid and solid | `periodic_both` | One passage of the fluid and of the solid. Two bodies. |
| Full 360, Fluid | `full_fluid` | The fluid for the full circle, with all blades cut out. One body. |
| Full 360, Solid | `full_solid` | The full runner solid. One body. |
| Full 360, Fluid and solid | `full_both` | The full fluid and the full solid, with shared interface faces. Two bodies. |

(A periodic passage is one slice of the machine between two blades. The full machine is this slice repeated around the axis.)
(A fillet is a rounded inside corner where the blade meets the hub or shroud.)
(The source of the text is `web/app.js` and `turboblade/blade_core.py`.)

Four choices need a hub solid: the two **Solid** choices and the two **Fluid and solid** choices. (The hub solid is the body of the hub under the blades.)
No example has a hub solid. For an example, the page opens the dialog "Hub solid needed" and writes no file.
To use these choices, turn on **Hub solid** in step 2, **Meridional shape**. Then export again.
The button **Export CAD** in the top bar opens a different dialog. Use the button **Export STEP** in step 7.

The program writes the STEP file, then reads it back and checks it.
The checks are: the shape is valid, the shells are closed, the number of solids is right, and the volume is above zero.
The page shows the text "STEP written and re-imported: CAD checks passed." when all checks pass.
If a check fails, the page shows an error message and no file is offered.

On a Windows 11 test computer, **Periodic, Fluid** for the compressor example took 21 to 24 seconds.
Your time can be different.

## 8. Find the file

After a successful export, the page shows two links:

- `geometry.step`: the STEP file.
- `cad_package.zip`: the STEP file plus `design.json` (the design), `manifest.json` (a record of the export) and `preview.json` (the preview mesh).

Click a link to download the file.
The page also shows the folder on your computer.
The program keeps every export in `workspace/exports/<job id>/` inside the TurboBlade Lab folder.
Each export has its own folder with a new random name.
The units in the file are millimetres. The machine axis is +Z.

To keep the workspace in another folder, set the environment variable `TURBOBLADE_WORKSPACE` to an absolute folder path before you start the program.

## What to do next

- Change the blade angle, thickness and meridional shape in steps 2 to 4, then export again.
- Read the [Machines](MACHINES.md) page for the other examples.
- Read [Known limitations](KNOWN_LIMITATIONS.md) before you give a STEP file to anyone.
