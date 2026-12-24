# Study: parameter sweeps

Version 0.1.0. Licence: MIT, copyright TurboBlade Lab contributors.

Back to the [README](../README.md).

This page is about the study feature of TurboBlade Lab. A study changes a few
parameters of one blade design, many times. For each change it builds a STEP file
(a standard file format for 3D solid shapes) and checks that the solid is valid.

A study does not run a flow solver. It does not rate the designs. A case that is
`CAD_READY` has a valid solid. That is all.

Tested platform: Windows 11 only. macOS and Linux are not tested for 0.1.0.

## Terms

| Term | Meaning |
|---|---|
| Project | A frozen copy of one design. A later edit of the design in the app does not change a project. |
| Study | A list of cases made from a project and a study file. |
| Case | One set of parameter values. One case gives one design. |
| Variable | A number that the study changes, for example the trailing-edge blade angle. |
| Binding | The link from a variable to one value in the design file. A binding names the value with a JSON pointer. Example: `/beta/2/4`. |
| DOE | Design of experiments. A rule that picks the parameter values for the cases. |
| Job | One run of the CAD builder over some cases of a study. |

## The study file

A study file is one JSON file. The example is `examples/study/tutorial.study.json`.
It has two variables and four cases:

```json
{
  "name": "EXAMPLE ONLY - 2 shapes x 2 operating values",
  "method": "grid",
  "samples": 4,
  "seed": 2026,
  "variables": [
    {"name":"te_beta","domain":"geometry","kind":"float","low":-39,"high":-37,"levels":2,"unit":"deg","bindings":[{"path":"/beta/2/4"}]},
    {"name":"rpm","domain":"operating","kind":"int","low":1400,"high":1600,"levels":2,"unit":"rpm","bindings":[{"path":"/speed_rpm"}]}
  ],
  "operating":{"example_only":true,"speed_rpm":1500},
  "simulation":{"status":"NOT_CONFIGURED","purpose":"software demonstration, not a CFD boundary-condition prescription"},
  "cad":{"kind":"blade","timeout_seconds":180}
}
```

The example is for learning the software. It is not an engineered design.

Main fields (source: `study/models.py`):

| Field | Meaning |
|---|---|
| `method` | How the cases are chosen: `lhs` (Latin hypercube), `random`, `sobol` (the sample count must be a power of two), `grid` (all combinations; at most 1024), or `manual` (you list the points). |
| `samples` | Number of cases: 1 to 1024. |
| `seed` | A whole number. The same seed gives the same cases. |
| `variables` | Up to 48 variables. A variable has a `name`, a `domain`, a `kind`, `low` and `high` (or a list of `values`), and one or more `bindings` (up to 128). |
| `domain` | `geometry` changes the blade. `operating` changes only the operating data of the case. It never changes the blade. |
| `kind` | `float`, `int`, or `choice`. |
| `bindings` | Each binding has a `path`, an optional `factor` and `offset`, and an `operation`: `replace` (set the value), `add` (add to the base value) or `scale` (multiply the base value). |
| `constraints` | Optional. Linear limits on the variables. Up to 64. |
| `operating`, `simulation` | Free notes that stay with each case. The program does not use them to build the blade. |
| `cad` | `kind` is the CAD output. The example uses `blade`. The page also offers `set`, `row`, `envelope`, `assembly`, `fluid` and `fluid_sector`. `timeout_seconds` is 5 to 3600. |

The `unit` text is only a label. It does not convert units. Geometry uses mm and degrees.

The blade angle `/beta/2/4` is the angle on the third layer at the fifth station.
The angle table that the path points into must be the active one in the design.
To list the values that a design lets you change, run `python -m study.cli variables --project <project id>`.

To see the full list of fields, run `python -m study.cli schemas`. The JSON schema
is also in `schemas/study.json`.

## What a study does not do

- It does not run a flow solver or a mesh generator.
- It does not rate a case or find the best case.
- It does not change a design in the app. Cases are separate designs.
- It does not evaluate formulas. A variable sets, adds or scales values. Each binding first computes `factor * x + offset` (default factor 1, offset 0) from the variable value `x`.

## Run a study from the command line

Run these commands in the repository folder. Use the Python from `.venv`.
On Windows the program is `.venv\Scripts\python.exe`.

1. Make the example project and study. The command uses the `axial_turbine` preset.
   It builds no CAD.

   ```
   python -m study.cli demo
   ```

   The result lists `project_id`, `study_id` and a summary. Tested result: 4 cases
   `PLANNED`, 0 rejected, 0 duplicate, 2 unique builds. Two cases share one shape
   because `rpm` does not change the blade.

2. Start the CAD job. Use the `study_id` from step 1. The `request-key` is a name
   that you choose. The same key with the same arguments gives the same job. `max-cases`
   limits the number of cases of this job.

   ```
   python -m study.cli start --study <study id> --request-key tutorial1 --max-cases 4
   ```

   The command returns at once. The CAD builder runs in a separate process.

3. Read the state of the job. The job is `COMPLETED` when all cases are done.

   ```
   python -m study.cli status --job <job id>
   ```

   Tested result: `COMPLETED`, 4 of 4 cases `CAD_READY`, 0 failed, 2 cache hits.
   The job finished in less than 5 s (Windows 11, one run, example study).

4. Read the cases.

   ```
   python -m study.cli cases --study <study id>
   ```

5. Write a ZIP file of the study.

   ```
   python -m study.cli bundle --study <study id>
   ```

   The result has the path of the ZIP file and its SHA-256 hash.

Other commands: `projects`, `studies`, `get`, `events`, `jobs`, `cancel`, `recover`,
`project-create`, `project-export`, `project-import`, `preview`, `create`,
`result-register`, `results`, `dataset`. Run `python -m study.cli --help`.

To use your own study file, make a project from your design file and then create the study:

```
python -m study.cli project-create --name "My project" --design my_design.json
python -m study.cli preview --project <project id> --spec my.study.json
python -m study.cli create --project <project id> --spec my.study.json
```

`preview` shows the cases without saving them. It also shows rejected and duplicate
cases. `create` saves the study. Neither command builds CAD.

On an error the command prints a JSON message on standard error and exits with code 2.

## Run a study in the page

1. Start the app (see the [README](../README.md)).
2. Click **Study** in the top bar. The study workspace opens. It has four tabs.
3. Tab **1. Plan**: click **Capture current design**. This makes a project from the design that is
   open in the workbench. The page adds one variable for the trailing-edge angle.
   Change the variables, the method, the number of samples and the CAD output.
   Click **Preview DOE** to see the cases. Click **Create immutable study** to save them.
4. Tab **2. Cases**: the table lists the cases and their states. **Details** shows one case.
   **Open design** puts the design of the case in the workbench. **View CAD** shows the solid.
   **STEP** downloads the STEP file of the case.
5. Tab **3. Jobs & evidence**: set the maximum number of cases and click **Start / resume CAD**.
   The page asks you to confirm. A progress bar shows the job. **Cancel current job** stops it.
6. Tab **4. Dataset preparation**: **Export study bundle** gives the ZIP file.

The page can import a study file only through **Advanced Study JSON**. Open that
section, paste the file, and tick **Use this JSON instead of form**.

Not tested for 0.1.0: a full run in the page with a design of your own.

## Case states

| State | Meaning |
|---|---|
| `PLANNED` | The case is formed. The CAD build has not run. |
| `REJECTED` | The parameter check refused the values. |
| `DUPLICATE` | An earlier case has the same build and the same operating and simulation data. Cases with the same shape but other operating values stay `PLANNED`. |
| `SCREENING`, `BUILDING` | The job works on the case now. |
| `CAD_READY` | The CAD build and its checks passed. |
| `SCREEN_FAILED`, `CAD_FAILED` | The check or the build failed. A new start does not retry them unless you ask (`--retry-failed`). |
| `CANCELLED`, `INTERRUPTED` | The job was stopped, or its worker stopped. |

`CAD_READY` means: the solid was built, written to a STEP file, read back, and
checked for validity, closed shell and volume. It does not mean that the shape
can be meshed or manufactured, or that it performs well.

A job ends as `COMPLETED`, `COMPLETED_WITH_ERRORS`, `PARTIAL`, `CANCELLED`, or `FAILED`.
After a crash, run `recover`. It marks jobs without a heartbeat for 60 s or more (the default)
as stale. Check your computer for old processes after a crash. `recover` does not stop them.

Limits (source: `python -m study.cli capabilities`): at most 1024 planned cases,
at most 1024 cases per job, one CAD worker at a time.

## What a study writes

All files go into the workspace folder. The default is `workspace/` in the repository.
Set the environment variable `TURBOBLADE_WORKSPACE` to use another folder.

| Path | Content |
|---|---|
| `workspace/study/study.sqlite3` | A local database file. It keeps projects, studies, cases, jobs and an event log. |
| `workspace/study/cache/<build id>/` | The built files of one shape: `geometry.step`, `preview.json`, `manifest.json`. A shape that two cases share is built once. The program checks the file hashes before it reuses a build. |
| `workspace/study/attempts/` and `workspace/study/logs/` | Working files and one log file per job. |
| `workspace/study/bundles/<id>.zip` | The ZIP that `bundle` writes. |
| `workspace/study/datasets/` | The dataset manifest (see below). |
| `workspace/incoming/` | The folder where you put outside result files. |

The ZIP of the tested example holds (source: run, 4 cases, 2 unique shapes):
`project.tbproj.json`, `study.json`, `cases.json`, for each case a folder
`cases/0000/` with `design.json`, `operating.json` and `simulation.json`,
and for each unique shape a folder `cad/<build id>/` with `geometry.step`,
`preview.json` and `manifest.json`. The ZIP also has a list of SHA-256 hashes.
The ZIP is for hand-over and audit. You cannot restore the database from it.
To plan the study again on another computer, import `project.tbproj.json`
(`project-import`). The import does not bring back the built CAD files or the job history.

Two STEP files from the same input can differ in their header. Do not compare
them byte by byte.

## Outside results and datasets

This part is for users who run a flow solver themselves.

- **Register a result.** Put the result files under `workspace/incoming/`. Write a
  result record in JSON and run `python -m study.cli result-register --study <study id> --file record.json`.
  The record names the case, the solver and its version, the metrics with units,
  and four yes-or-no checks: `converged`, `mass_balance`, `metric_stability` and `mesh_accepted`.
  The program copies and hashes the files. It does not run the solver and does not
  check the result. Run `python -m study.cli schemas` for the exact record format.
- **Export a dataset manifest.** `python -m study.cli dataset --study <study id>` writes
  a list of cases with passed outside results. It groups cases by shape, so that one shape
  does not appear in both the training part and the test part. It needs at least three
  groups of shapes.
  Without outside results the command stops with the message
  "No eligible external CFD results. CAD files or fixtures are not training labels."
  (tested on the example study).

The manifest is a plain list. It does not train a model and does not convert fields.

## Facts and sources

| Fact | Source |
|---|---|
| Study fields, limits, states | `study/models.py`, `python -m study.cli capabilities` |
| Commands | `study/cli.py` |
| Page tabs and buttons | `web/study.js` |
| Files in the ZIP and in `workspace/` | `study/datasets.py`, `study/store.py`, and one run of the example |
| Example result (4 cases, 2 builds, 4 `CAD_READY`) | one run on Windows 11, 2026-12-20 |
