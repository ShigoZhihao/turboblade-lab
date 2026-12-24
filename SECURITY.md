# Security

## Supported version

Only the latest release gets security fixes.

## Report a vulnerability

Do not open a public issue for a security problem.

1. Open the **Security** tab of this repository.
2. Click **Report a vulnerability**.
3. Describe the problem, the version and the steps to repeat it.

The report is private. Only you and the maintainers can read it.

## What the tool does on your computer

- The page is a local server on `127.0.0.1`, port 8765. It checks origin and host, but it has no login.
  Use it only on your own computer. Do not make it reachable from a network.
- The tool writes its files to the folder `workspace/`, or to the folder in the environment variable `TURBOBLADE_WORKSPACE`.
- The first start downloads the packages listed in `requirements.txt`.

More details are in [Known limitations](docs/KNOWN_LIMITATIONS.md).
