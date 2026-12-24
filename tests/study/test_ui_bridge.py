"""HTTP command entry and the Server-Sent Events bridge to the open page.

Stream tests use a real uvicorn server in a thread: the Starlette TestClient waits
for the whole response body, so it cannot read an endless event stream.
"""
import http.client
import json
import socket
import threading
import time
import pytest
import uvicorn
from fastapi.testclient import TestClient
from turboblade import blade_core as core
from turboblade import commands
import mcp_server
from turboblade import ui_bridge
from app import app


@pytest.fixture(autouse=True)
def fresh_bridge(monkeypatch):
    monkeypatch.setattr(ui_bridge, 'BRIDGE', ui_bridge.UIBridge())
    monkeypatch.setattr(ui_bridge, 'KEEPALIVE_S', 0.2)
    monkeypatch.setattr(ui_bridge, 'TIMEOUT_S', 5.0)


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture(scope='module')
def server():
    sock = socket.socket()
    sock.bind(('127.0.0.1', 0))
    port = sock.getsockname()[1]
    sock.close()
    srv = uvicorn.Server(uvicorn.Config(app, host='127.0.0.1', port=port, log_level='warning'))
    thread = threading.Thread(target=srv.run, daemon=True)
    thread.start()
    deadline = time.time() + 10
    while not srv.started:
        assert time.time() < deadline, 'uvicorn did not start'
        time.sleep(0.05)
    yield port
    srv.should_exit = True
    thread.join(5)


def post(port, path, body, timeout=10):
    c = http.client.HTTPConnection('127.0.0.1', port, timeout=timeout)
    c.request('POST', path, json.dumps(body), {'Content-Type': 'application/json'})
    r = c.getresponse()
    data = json.loads(r.read() or b'null')
    c.close()
    return r.status, data


class FakePage(threading.Thread):
    """Reads the event stream like EventSource and answers commands by POST."""

    def __init__(self, port, answer=True):
        super().__init__(daemon=True)
        self.port, self.answer = port, answer
        self.ready, self.got = threading.Event(), threading.Event()
        self.first_event_s, self.headers, self.commands = None, {}, []
        self.conn = http.client.HTTPConnection('127.0.0.1', port, timeout=10)

    def run(self):
        start = time.time()
        self.conn.request('GET', '/api/ui/events', headers={'Accept': 'text/event-stream'})
        r = self.conn.getresponse()
        self.status, self.headers = r.status, dict(r.getheaders())
        event = None
        try:
            while True:
                line = r.readline()
                if not line:
                    return
                line = line.decode().rstrip('\n')
                if line.startswith('event: '):
                    event = line[7:]
                elif line.startswith('data: '):
                    data = json.loads(line[6:])
                    if event == 'ready':
                        self.first_event_s = time.time() - start
                        self.ready.set()
                    elif event == 'command':
                        self.commands.append(data)
                        self.got.set()
                        if self.answer:
                            post(self.port, '/api/ui/results/' + data['rid'],
                                 {'ok': True, 'result': {'echo': data['args'], 'id': data['id']}})
        except (OSError, ValueError, AttributeError):
            return   # close() from the test thread ends the read in one of these ways

    def close(self):
        self.conn.close()


def wait_for(condition, seconds=5):
    deadline = time.time() + seconds
    while not condition():
        assert time.time() < deadline
        time.sleep(0.05)


# The plan marked this as untested: @app.middleware('http') is Starlette's
# BaseHTTPMiddleware, which wraps the response body. Check that it does not
# buffer the endless stream, still adds its headers, and lets a closed client
# end the stream so the page is unregistered.
def test_middleware_passes_live_stream(server):
    page = FakePage(server)
    page.start()
    assert page.ready.wait(5), 'first event not delivered while the stream is open'
    assert page.status == 200 and page.first_event_s < 2
    assert page.headers['content-type'].startswith('text/event-stream')
    assert page.headers['x-content-type-options'] == 'nosniff'
    assert page.headers['cache-control'] == 'no-store'
    assert len(ui_bridge.BRIDGE.pages) == 1
    page.close()
    wait_for(lambda: not ui_bridge.BRIDGE.pages)


def test_list_returns_registry(client):
    r = client.get('/api/commands')
    assert r.status_code == 200
    body = r.json()
    assert [c['id'] for c in body['commands']] == [c['id'] for c in commands.commands()]
    assert all('input_schema' in c and 'annotations' in c for c in body['commands'])


def test_every_service_command_has_a_handler():
    for c in commands.commands():
        if c['kind'] == 'service':
            assert c['id'] in mcp_server.VALIDATORS or c['id'] in ui_bridge.LOCAL_SERVICES, c['id']


def test_service_command_matches_mcp_dispatch(client):
    r = client.post('/api/commands/blade_presets', json={})
    assert r.status_code == 200, r.text
    assert r.json() == {'id': 'blade_presets', 'kind': 'service',
                        'result': json.loads(json.dumps(mcp_server.dispatch('blade_presets', {})))}
    created = client.post('/api/commands/blade_create', json={'preset_name': 'axial_turbine'}).json()['result']
    r = client.post('/api/commands/blade_validate', json={'design_id': created['design_id']})
    assert r.status_code == 200
    expected = json.loads(json.dumps(mcp_server.dispatch('blade_validate', {'design_id': created['design_id']})))
    assert r.json()['result'] == expected


def test_local_service_command_matches_route(client):
    design = core.preset('axial_turbine')
    r = client.post('/api/commands/design_hydraulics', json={'design': design})
    assert r.status_code == 200, r.text
    assert r.json()['result'] == client.post('/api/hydraulics', json={'design': design}).json()


@pytest.mark.cad
def test_large_preview_passes_the_route(client):
    """The page gets the preview through this route. The largest example preview (Francis turbine, full runner,
    fluid and solid) is far above the 2 MB cap of inputs, and the route must still return it."""
    from solid_fixture import with_solids
    design = with_solids(core.preset('francis_turbine'))
    r = client.post('/api/commands/export_preview', json={'choice': 'full_both', 'design': design})
    assert r.status_code == 200, r.text[:300]
    assert len(r.content) > 2_000_000
    out = r.json()['result']
    assert [b['role'] for b in out['bodies']] == ['fluid', 'solid']
    assert out['triangle_count'] == sum(b['triangle_count'] for b in out['bodies'])


def test_unknown_command_404(client):
    r = client.post('/api/commands/no_such_command', json={})
    assert r.status_code == 404 and 'no_such_command' in r.json()['detail']


def test_invalid_arguments_4xx(client):
    r = client.post('/api/commands/blade_get', json={'design_id': 'x', 'extra': 1})
    assert r.status_code == 422 and 'Invalid tool arguments' in r.json()['detail']
    r = client.post('/api/commands/theme_set', json={'mode': 'purple'})
    assert r.status_code == 422 and 'Invalid command arguments' in r.json()['detail']
    r = client.post('/api/commands/blade_presets', content=b'[1]', headers={'content-type': 'application/json'})
    assert r.status_code == 422


def test_page_command_without_page_409(client):
    r = client.post('/api/commands/theme_set', json={'mode': 'dark'})
    assert r.status_code == 409 and r.json()['detail'] == 'No open TurboBlade page'


def test_page_command_round_trip(server):
    page = FakePage(server)
    page.start()
    assert page.ready.wait(5)
    status, body = post(server, '/api/commands/theme_set', {'mode': 'dark'})
    assert status == 200, body
    assert body == {'id': 'theme_set', 'kind': 'page', 'result': {'echo': {'mode': 'dark'}, 'id': 'theme_set'}}
    assert len(page.commands[0]['rid']) == 32 and not ui_bridge.BRIDGE.pending
    page.close()


def test_newest_page_gets_the_command(server):
    old, new = FakePage(server), FakePage(server)
    old.start()
    assert old.ready.wait(5)
    new.start()
    assert new.ready.wait(5)
    status, _ = post(server, '/api/commands/view_fit', {})
    assert status == 200 and new.commands and not old.commands
    old.close()
    new.close()


def test_page_timeout_504(server, monkeypatch):
    monkeypatch.setattr(ui_bridge, 'TIMEOUT_S', 0.5)
    page = FakePage(server, answer=False)
    page.start()
    assert page.ready.wait(5)
    status, body = post(server, '/api/commands/view_fit', {})
    assert status == 504 and 'did not answer' in body['detail']
    assert page.got.is_set() and not ui_bridge.BRIDGE.pending
    # A late answer finds no pending command.
    assert post(server, '/api/ui/results/' + page.commands[0]['rid'], {'ok': True})[0] == 404
    page.close()


def test_page_error_and_closed_page(server):
    page = FakePage(server, answer=False)
    page.start()
    assert page.ready.wait(5)
    out = {}
    caller = threading.Thread(target=lambda: out.update(r=post(server, '/api/commands/view_fit', {})))
    caller.start()
    assert page.got.wait(5)
    rid = page.commands[0]['rid']
    assert post(server, '/api/ui/results/' + rid, {'ok': False, 'error': 'no canvas'})[0] == 200
    caller.join(5)
    assert out['r'] == (422, {'detail': 'no canvas'})
    page.got.clear()
    caller = threading.Thread(target=lambda: out.update(r=post(server, '/api/commands/view_fit', {})))
    caller.start()
    assert page.got.wait(5)
    page.close()
    caller.join(5)
    assert out['r'][0] == 409 and 'closed' in out['r'][1]['detail']


def test_foreign_origin_403_on_new_routes(client):
    bad = {'origin': 'https://evil.example'}
    assert client.get('/api/commands', headers=bad).status_code == 403
    assert client.post('/api/commands/blade_presets', json={}, headers=bad).status_code == 403
    assert client.post('/api/commands/theme_set', json={'mode': 'dark'}, headers=bad).status_code == 403
    assert client.get('/api/ui/events', headers=bad).status_code == 403
    assert client.post('/api/ui/results/' + 'a' * 32, json={'ok': True}, headers=bad).status_code == 403
    assert not ui_bridge.BRIDGE.pages
