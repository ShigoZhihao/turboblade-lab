"""Shared command registry: one list of commands for GUI buttons, Ctrl+K, HTTP and MCP.

The data lives in web/commands.json so that the page (inlined by build_html.py) and
Python read the same file. This module loads it, validates it against
REGISTRY_SCHEMA (JSON Schema Draft 2020-12), checks cross references, and resolves
service entries against the MCP tool list so that a tool's input schema and
annotations are defined in one place only.
"""
from __future__ import annotations
import copy
import json
from functools import lru_cache
from pathlib import Path
from jsonschema import Draft202012Validator

REGISTRY_PATH = Path(__file__).resolve().parents[1] / 'web' / 'commands.json'
ID_PATTERN = '^[a-z][a-z0-9]*(_[a-z0-9]+)*$'

_ANNOTATIONS = {
    'type': 'object',
    'properties': {'readOnly': {'type': 'boolean'}, 'destructive': {'type': 'boolean'},
                   'idempotent': {'type': 'boolean'}},
    'required': ['readOnly', 'destructive', 'idempotent'],
    'additionalProperties': False,
}

REGISTRY_SCHEMA = {
    '$schema': 'https://json-schema.org/draft/2020-12/schema',
    '$id': 'turboblade://schemas/commands',
    'title': 'TurboBlade Lab command registry',
    'type': 'object',
    'properties': {
        'registry_version': {'type': 'string', 'pattern': r'^\d+\.\d+\.\d+$'},
        'description': {'type': 'string'},
        'groups': {
            'type': 'array', 'minItems': 1,
            'items': {'type': 'object',
                      'properties': {'id': {'type': 'string', 'pattern': ID_PATTERN},
                                     'title': {'type': 'string', 'minLength': 1}},
                      'required': ['id', 'title'], 'additionalProperties': False},
        },
        'commands': {
            'type': 'array', 'minItems': 1,
            'items': {
                'type': 'object',
                'properties': {
                    'id': {'type': 'string', 'pattern': ID_PATTERN, 'maxLength': 64},
                    'title': {'type': 'string', 'minLength': 1, 'maxLength': 80},
                    'group': {'type': 'string', 'pattern': ID_PATTERN},
                    # Where the command runs: the Python process or the open browser page.
                    'kind': {'enum': ['service', 'page']},
                    'keywords': {'type': 'array', 'items': {'type': 'string', 'minLength': 1}},
                    'shortcut': {'type': 'string', 'minLength': 1},
                    # True when the command edits the working design in the page (undo history).
                    'changes_design': {'type': 'boolean'},
                    'input_schema': {'type': 'object', 'properties': {'type': {'const': 'object'}},
                                     'required': ['type']},
                    'annotations': _ANNOTATIONS,
                },
                'required': ['id', 'title', 'group', 'kind', 'keywords', 'changes_design'],
                'additionalProperties': False,
                # Page commands have no MCP twin, so they must carry their own schema.
                'if': {'properties': {'kind': {'const': 'page'}}},
                'then': {'required': ['input_schema', 'annotations']},
            },
        },
        # Old web/app.js `actions` keys mapped to a command plus fixed arguments.
        'aliases': {
            'type': 'object',
            'additionalProperties': {
                'type': 'object',
                'properties': {'command': {'type': 'string', 'pattern': ID_PATTERN},
                               'args': {'type': 'object'}},
                'required': ['command', 'args'], 'additionalProperties': False,
            },
        },
    },
    'required': ['registry_version', 'groups', 'commands', 'aliases'],
    'additionalProperties': False,
}


class RegistryError(ValueError):
    """The registry file breaks the schema or a cross reference."""


def load_raw(path: Path | str = REGISTRY_PATH) -> dict:
    """Read and schema-check the registry file as written (no MCP merge)."""
    data = json.loads(Path(path).read_text(encoding='utf-8'))
    errors = sorted(Draft202012Validator(REGISTRY_SCHEMA).iter_errors(data), key=lambda e: list(e.path))
    if errors:
        e = errors[0]
        raise RegistryError('commands.json ' + '/'.join(map(str, e.path)) + ': ' + e.message)
    return data


def _mcp_tools() -> list[dict]:
    # Imported late: mcp_server imports the study engine, and later work packages
    # may import this module from mcp_server.
    import mcp_server
    return mcp_server.TOOLS


def resolve(data: dict, tools: list[dict] | None = None) -> dict:
    """Return a copy where every command has input_schema and annotations.

    A service command with an MCP tool of the same id takes the tool's input schema
    and annotations; declaring them again in the file is an error (one source).
    Raises RegistryError on any broken cross reference.
    """
    tools = _mcp_tools() if tools is None else tools
    by_tool = {t['name']: t for t in tools}
    out = copy.deepcopy(data)
    groups = [g['id'] for g in out['groups']]
    if len(set(groups)) != len(groups):
        raise RegistryError('duplicate group id')
    seen: set[str] = set()
    for c in out['commands']:
        cid = c['id']
        if cid in seen:
            raise RegistryError('duplicate command id ' + cid)
        seen.add(cid)
        if c['group'] not in groups:
            raise RegistryError(cid + ': unknown group ' + c['group'])
        tool = by_tool.get(cid)
        if tool is not None:
            if c['kind'] != 'service':
                raise RegistryError(cid + ': MCP tool id must be a service command')
            if 'input_schema' in c or 'annotations' in c:
                raise RegistryError(cid + ': schema and annotations come from the MCP tool')
            hints = tool.get('annotations', {})
            c['input_schema'] = copy.deepcopy(tool['inputSchema'])
            c['annotations'] = {'readOnly': bool(hints.get('readOnlyHint', False)),
                                'destructive': bool(hints.get('destructiveHint', False)),
                                'idempotent': bool(hints.get('idempotentHint', False))}
            c['description'] = tool.get('description', '')
        elif 'input_schema' not in c or 'annotations' not in c:
            raise RegistryError(cid + ': needs input_schema and annotations (no MCP tool)')
        Draft202012Validator.check_schema(c['input_schema'])
        if c['changes_design'] and c['annotations']['readOnly']:
            raise RegistryError(cid + ': a design-changing command cannot be readOnly')
    by_id = {c['id']: c for c in out['commands']}
    for key, alias in out['aliases'].items():
        target = by_id.get(alias['command'])
        if target is None:
            raise RegistryError('alias ' + key + ': unknown command ' + alias['command'])
        errs = list(Draft202012Validator(target['input_schema']).iter_errors(alias['args']))
        if errs:
            raise RegistryError('alias ' + key + ': ' + errs[0].message)
    return out


@lru_cache(maxsize=1)
def registry() -> dict:
    """Validated, resolved registry from web/commands.json (cached)."""
    return resolve(load_raw())


def commands() -> list[dict]:
    return registry()['commands']


def get(command_id: str) -> dict:
    for c in commands():
        if c['id'] == command_id:
            return c
    raise KeyError(command_id)


def from_alias(action: str) -> tuple[str, dict]:
    """Map an old page action key to (command id, arguments)."""
    a = registry()['aliases'][action]
    return a['command'], copy.deepcopy(a['args'])
