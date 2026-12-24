"""Command registry (web/commands.json + commands.py) contract checks."""
import copy
import json
import re
from pathlib import Path
import pytest
from jsonschema import Draft202012Validator
from turboblade import commands
import mcp_server

ROOT = Path(__file__).resolve().parents[2]
SNAKE = re.compile(r'^[a-z][a-z0-9]*(_[a-z0-9]+)*$')


def legacy_action_keys(source: str) -> list[str]:
    """Top-level keys of the legacy action object in web/app.js.

    The object is `const legacy={...}` (the old implementations that page command
    handlers call); `TurboBladeApp.actions` is built from the alias table.
    A small scanner: it skips strings, template literals and regex literals and
    reads an identifier key after each '{' or ',' at depth 1.
    """
    marker = 'const legacy={' if 'const legacy={' in source else 'const actions={'
    start = source.index(marker) + len(marker) - 1
    keys, depth, i, n = [], 0, start, len(source)
    expect_key = False
    prev = ''  # last significant character, to tell a regex '/' from a division
    while i < n:
        ch = source[i]
        if ch in '\'"`':
            q, i = ch, i + 1
            while source[i] != q:
                i += 2 if source[i] == '\\' else 1
            i += 1; prev = q; expect_key = False
            continue
        if ch == '/' and source[i + 1] == '/':
            i = source.index('\n', i); continue
        if ch == '/' and source[i + 1] == '*':
            i = source.index('*/', i) + 2; continue
        if ch == '/' and prev in '(,=:[!&|?{};':
            i += 1
            in_class = False
            while in_class or source[i] != '/':
                if source[i] == '\\': i += 1
                elif source[i] == '[': in_class = True
                elif source[i] == ']': in_class = False
                i += 1
            i += 1; prev = '/'; expect_key = False
            continue
        if ch.isspace():
            i += 1; continue
        if ch in '{([':
            depth += 1
            expect_key = depth == 1 and ch == '{'
        elif ch in '})]':
            depth -= 1
            if depth == 0:
                return keys
            expect_key = False
        elif ch == ',' and depth == 1:
            expect_key = True
        elif expect_key and (ch.isalpha() or ch in '_$'):
            m = re.match(r'[A-Za-z_$][A-Za-z0-9_$]*', source[i:])
            j = i + m.end()
            while source[j].isspace(): j += 1
            if source[j] in ':,(}':
                keys.append(m.group())
            i += m.end(); prev = 'a'; expect_key = False
            continue
        else:
            expect_key = False
        prev = ch
        i += 1
    raise AssertionError('actions object not closed')


@pytest.fixture(scope='module')
def raw():
    return commands.load_raw()


@pytest.fixture(scope='module')
def reg():
    return commands.registry()


def test_registry_schema_is_valid_draft_2020_12_and_file_validates(raw):
    Draft202012Validator.check_schema(commands.REGISTRY_SCHEMA)
    Draft202012Validator(commands.REGISTRY_SCHEMA).validate(raw)


def test_command_ids_unique_and_snake_case(raw):
    ids = [c['id'] for c in raw['commands']]
    assert len(ids) == len(set(ids))
    assert all(SNAKE.match(i) for i in ids), [i for i in ids if not SNAKE.match(i)]


def test_every_mcp_tool_is_a_service_command(reg):
    by_id = {c['id']: c for c in reg['commands']}
    for tool in mcp_server.TOOLS:
        assert tool['name'] in by_id, tool['name']
        c = by_id[tool['name']]
        assert c['kind'] == 'service'
        assert c['input_schema'] == tool['inputSchema']
        assert c['annotations']['readOnly'] == tool['annotations']['readOnlyHint']


def test_every_legacy_action_has_alias(reg):
    keys = legacy_action_keys((ROOT / 'web' / 'app.js').read_text(encoding='utf-8'))
    assert len(keys) >= 38 and len(keys) == len(set(keys)), keys
    missing = [k for k in keys if k not in reg['aliases']]
    assert not missing, missing
    stale = sorted(set(reg['aliases']) - set(keys))
    assert not stale, stale


def test_every_command_declares_place_schema_and_design_effect(reg):
    for c in reg['commands']:
        assert c['kind'] in ('service', 'page'), c['id']
        assert isinstance(c['changes_design'], bool), c['id']
        Draft202012Validator.check_schema(c['input_schema'])
        assert c['input_schema']['type'] == 'object', c['id']
        assert set(c['annotations']) == {'readOnly', 'destructive', 'idempotent'}, c['id']
        if c['kind'] == 'page':
            assert c['input_schema'].get('additionalProperties') is False, c['id']


def test_groups_referenced_and_used(reg):
    used = {c['group'] for c in reg['commands']}
    assert used == {g['id'] for g in reg['groups']}


def test_planned_scope_commands_present(reg):
    ids = {c['id'] for c in reg['commands']}
    needed = {'view_open', 'view_close', 'dock_split', 'dock_move', 'dock_reset', 'dock_layout_get',
              'cone_enable', 'cone_control_set', 'cone_control_add', 'cone_control_remove', 'cone_tip_set',
              'regions_enable', 'region_control_set', 'region_control_add', 'region_control_remove', 'region_end_set', 'view_spin', 'view_show', 'view_shroud_set', 'view_render_set', 'view_clip_set', 'view_group_set', 'theme_set',
              'step_open', 'step_next', 'step_prev', 'learn_open', 'design_preview', 'design_hydraulics',
              'solid_enable', 'solid_point_set', 'solid_point_add', 'solid_point_remove', 'solid_anchor_set', 'solid_reset',
              'gas_enable', 'gas_set'}
    assert needed <= ids, needed - ids


def test_alias_lookup_and_get():
    assert commands.from_alias('iso') == ('view_set', {'preset': 'iso'})
    assert commands.get('history_undo')['shortcut'] == 'Ctrl+Z'
    with pytest.raises(KeyError):
        commands.get('no_such_command')


def test_resolve_rejects_broken_references(raw):
    bad = copy.deepcopy(raw)
    bad['aliases']['undo'] = {'command': 'missing_cmd', 'args': {}}
    with pytest.raises(commands.RegistryError):
        commands.resolve(bad)
    bad = copy.deepcopy(raw)
    bad['commands'].append(copy.deepcopy(bad['commands'][0]))
    with pytest.raises(commands.RegistryError):
        commands.resolve(bad)
    bad = copy.deepcopy(raw)
    bad['aliases']['iso'] = {'command': 'view_set', 'args': {'preset': 'front'}}
    with pytest.raises(commands.RegistryError):
        commands.resolve(bad)


def test_scanner_reads_shorthand_and_skips_strings():
    src = "const actions={a:()=>{x('b:c,d')},help,e:/[,}]/.test(s),f(){return 1},g:`${h}`};"
    assert legacy_action_keys(src) == ['a', 'help', 'e', 'f', 'g']


def test_registry_file_is_plain_json_for_the_page():
    text = (ROOT / 'web' / 'commands.json').read_text(encoding='utf-8')
    assert '</script' not in text.lower()
    json.loads(text)
