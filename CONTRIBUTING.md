# Contributing to TurboBlade Lab

Thank you for your interest. Bug reports, ideas, corrections of the engineering model and pull requests are welcome.
You do not have to write code to help. A design that fails, with the steps to repeat it, is very useful.

## Report a bug

1. Search the [issues](https://github.com/ShigoZhihao/turboblade-lab/issues) first. If the problem is already there, add your information to that issue.
2. Read [Known limitations](docs/KNOWN_LIMITATIONS.md). It lists what the tool does not do.
3. Open a new issue with the form **Bug report**. Give the version, the steps, the full message and, if you can share it, the design file (**File**, then **Save design**).

Remove private data, such as names, file paths and customer designs, before you send text, pictures or files.

## Suggest a feature

Open an issue with the form **Feature request**. Describe the machine and the task first, then the behaviour you would like.
For a change of an equation or a convention, name the book or paper it comes from.

## Change the code

For a small fix, open a pull request. For a larger change, open an issue first, so that we can agree on the direction before you do the work.

### Set up

You need Python 3.11, 3.12 or 3.13, and Node.js for the tests that compare the page with the server.
On Windows, in the folder of your clone:

```
py -3.12 -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt -r requirements-test.txt
.venv\Scripts\python.exe app.py
```

Replace `3.12` with your Python version if it is 3.11 or 3.13.
The last command starts the program and opens the page in your web browser.

### Where things are

The [README](README.md#what-is-in-each-folder) has a table of the folders, and [turboblade/README.md](turboblade/README.md) explains each Python file.
`TurboBlade_Lab.html` and `schemas/` are built from other files. Do not edit them by hand.

### Rules for a change

- After a change in `web/`, `docs/UI_THEME.json` (colours) or `turboblade/version.py`, build the page again: `.venv\Scripts\python.exe scripts\build_html.py`
- After a change of the study models or the MCP tools, build the schemas again: `.venv\Scripts\python.exe scripts\export_schemas.py`
- `turboblade/presets.json` and `web/presets.js` hold the same example machines. Change both.
- Geometry checks exist in Python and in JavaScript. Change both, so that the page and the server give the same answer.
- Never make a failed shape pass by changing a value without telling the user. Refuse the shape and say why.
- Add or change a test for each change of behaviour, and update the documentation in the same pull request.

### Run the tests

```
.venv\Scripts\python.exe -m pytest -m "not cad"
```

This leaves out the slow tests that build real CAD solids. Run all Python tests before you open a pull request that touches the geometry or the export:

```
.venv\Scripts\python.exe -m pytest
```

After a change of the page, also run the page tests. In PowerShell:

```
.venv\Scripts\python.exe -m pytest tests/theme_contrast.py
foreach ($t in 'course_content','dock_model','frame_model','learn_content','metrics','report','solid_parity','theme_storage','view3d_clip') { node "tests/$t.js"; if ($LASTEXITCODE) { "FAILED: $t" } }
```

### Open the pull request

- One subject per pull request.
- Say what changes for the user, why, and how you tested it. Add a picture when the page looks different.
- Your contribution is licensed under the [MIT License](LICENSE.txt) of this repository.

## How we work together

Be kind, and assume good intent. We follow the [Contributor Covenant](https://www.contributor-covenant.org/).

## Security

Do not report a security problem in a public issue. Follow [Security](SECURITY.md).
