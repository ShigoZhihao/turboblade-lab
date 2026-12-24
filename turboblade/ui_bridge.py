"""HTTP entry for the shared command registry and the live bridge to the open page.

Routes (all behind the app's local-only middleware: origin check, size limit):
- GET  /api/commands              resolved registry from web/commands.json
- POST /api/commands/{id}         body = argument object; runs a service command in
                                  this process, or forwards a page command to the page
- GET  /api/ui/events             Server-Sent Events stream read by the open page
- POST /api/ui/results/{rid}      the page's answer to one forwarded command

Why Server-Sent Events: push to the page is one-way, the answer reuses a normal
POST with the same origin and size checks, EventSource reconnects by itself, and
no extra package is needed (WebSocket support would need one).

State is in memory only. Commands go to the newest connected page. Each forwarded
command has a random request id (rid); the answer must quote it. The bridge lives
on the server's event loop: routes that touch it are async.
"""
from __future__ import annotations
import asyncio
import json
import secrets
from typing import Any, Callable
from fastapi import APIRouter, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from jsonschema import Draft202012Validator
from pydantic import BaseModel, ConfigDict, Field
from turboblade import blade_core as core
from turboblade import commands
from study.planning import clean_json

TIMEOUT_S = 10.0     # how long a caller waits for the page to answer
KEEPALIVE_S = 15.0   # comment line interval; a write also detects a closed page
NO_PAGE = 'No open TurboBlade page'

# Service commands without an MCP tool, registered by app.py so that the HTTP
# route and the command share one function: id -> callable(args) -> result.
LOCAL_SERVICES: dict[str, Callable[[dict], Any]] = {}


def _export_preview(args: dict) -> Any:
    from turboblade import service   # late: service imports the CAD stack
    return service.export_preview(**args)


LOCAL_SERVICES['export_preview'] = _export_preview


class NoPage(Exception):
    """No page is connected, or the page closed before it answered."""


class PageError(Exception):
    """The page ran the command and reported an error."""


class Page:
    def __init__(self) -> None:
        self.page_id = secrets.token_hex(8)
        self.queue: asyncio.Queue = asyncio.Queue()


class UIBridge:
    def __init__(self) -> None:
        self.pages: list[Page] = []
        self.pending: dict[str, tuple[asyncio.Future, Page]] = {}

    def connect(self) -> Page:
        page = Page()
        self.pages.append(page)
        return page

    def disconnect(self, page: Page) -> None:
        if page in self.pages:
            self.pages.remove(page)
        # Fail fast instead of letting callers wait for the full timeout.
        for rid, (future, owner) in list(self.pending.items()):
            if owner is page and not future.done():
                future.set_exception(NoPage(NO_PAGE + ' (the page closed)'))

    async def call(self, command_id: str, args: dict, timeout: float) -> Any:
        if not self.pages:
            raise NoPage(NO_PAGE)
        page = self.pages[-1]
        rid = secrets.token_hex(16)
        future = asyncio.get_running_loop().create_future()
        self.pending[rid] = (future, page)
        try:
            await page.queue.put({'rid': rid, 'id': command_id, 'args': args})
            return await asyncio.wait_for(future, timeout)
        finally:
            self.pending.pop(rid, None)

    def resolve(self, rid: str, ok: bool, result: Any, error: str | None) -> bool:
        entry = self.pending.get(rid)
        if entry is None or entry[0].done():
            return False
        future = entry[0]
        if ok:
            future.set_result(result)
        else:
            future.set_exception(PageError(error or 'The page reported an error'))
        return True


BRIDGE = UIBridge()
router = APIRouter(tags=['Commands'])


class PageResult(BaseModel):
    model_config = ConfigDict(extra='forbid')
    ok: bool
    result: Any = None
    error: str | None = Field(default=None, max_length=4000)


def _reject_constant(value: str):
    raise ValueError('Nonfinite JSON number')


async def _arguments(request: Request) -> dict:
    raw = await request.body()
    if not raw.strip():
        return {}
    try:
        args = json.loads(raw, parse_constant=_reject_constant)
    except (ValueError, UnicodeDecodeError) as exc:
        raise HTTPException(422, detail='Body must be a JSON object of command arguments') from exc
    if not isinstance(args, dict):
        raise HTTPException(422, detail='Body must be a JSON object of command arguments')
    return args


def _run_service(command_id: str, args: dict) -> Any:
    import mcp_server
    if command_id in mcp_server.VALIDATORS:
        data = mcp_server.dispatch(command_id, args)   # same path as MCP tools/call
    elif command_id in LOCAL_SERVICES:
        _validate(commands.get(command_id), args)
        data = LOCAL_SERVICES[command_id](args)
    else:
        raise HTTPException(501, detail='Service command has no handler: ' + command_id)
    return _reply_json(data)


def _reply_json(data: Any) -> Any:
    """Strict JSON copy of a service reply: no NaN or Infinity, keys sorted, as clean_json gives.
    No size cap: clean_json caps inputs and stored objects at 2 MB, but a reply is generated here,
    and its generator bounds its size (export_preview: service.PREVIEW_MAX_TRIANGLES)."""
    return json.loads(json.dumps(data, sort_keys=True, separators=(',', ':'), allow_nan=False, ensure_ascii=True))


def _validate(command: dict, args: dict) -> None:
    clean_json(args)
    errors = sorted(Draft202012Validator(command['input_schema']).iter_errors(args), key=lambda e: str(e.path))
    if errors:
        raise core.DesignError('Invalid command arguments: ' + errors[0].message)


@router.get('/api/commands')
def list_commands():
    return commands.registry()


@router.post('/api/commands/{command_id}')
async def run_command(command_id: str, request: Request):
    try:
        command = commands.get(command_id)
    except KeyError:
        raise HTTPException(404, detail='Unknown command: ' + command_id) from None
    args = await _arguments(request)
    if command['kind'] == 'service':
        # Service code may block (CAD export), so keep it off the event loop.
        result = await run_in_threadpool(_run_service, command_id, args)
    else:
        _validate(command, args)
        try:
            result = await BRIDGE.call(command_id, args, TIMEOUT_S)
        except NoPage as exc:
            raise HTTPException(409, detail=str(exc)) from None
        except asyncio.TimeoutError:
            raise HTTPException(504, detail='The page did not answer within %g s' % TIMEOUT_S) from None
        except PageError as exc:
            raise HTTPException(422, detail=str(exc)) from None
    return {'id': command_id, 'kind': command['kind'], 'result': result}


def _event(name: str, data: Any) -> str:
    return 'event: ' + name + '\ndata: ' + json.dumps(data, ensure_ascii=True, allow_nan=False) + '\n\n'


@router.get('/api/ui/events')
async def ui_events(request: Request):
    async def stream():
        # Register only once the stream runs, so a request cancelled earlier leaves no page.
        page = BRIDGE.connect()
        try:
            yield _event('ready', {'page_id': page.page_id})
            while True:
                try:
                    message = await asyncio.wait_for(page.queue.get(), KEEPALIVE_S)
                except asyncio.TimeoutError:
                    if await request.is_disconnected():
                        return
                    yield ': keep-alive\n\n'
                    continue
                yield _event('command', message)
        finally:
            # Runs when the client closes: the next write fails and the generator closes.
            BRIDGE.disconnect(page)

    return StreamingResponse(stream(), media_type='text/event-stream')


@router.post('/api/ui/results/{rid}')
async def ui_result(rid: str, body: PageResult):
    if not BRIDGE.resolve(rid, body.ok, body.result, body.error):
        raise HTTPException(404, detail='No pending command with this request id')
    return {'ok': True}
