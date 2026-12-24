"""Loopback-only web application. Run: python app.py"""
from __future__ import annotations
import threading,time,webbrowser
from pathlib import Path
from typing import Any
from fastapi import FastAPI,HTTPException,Request
from fastapi.responses import FileResponse,JSONResponse
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from pydantic import BaseModel,ConfigDict,Field
from turboblade import blade_core as core
from turboblade import service
from study.routes import router as study_router
from turboblade import ui_bridge
from pydantic import ValidationError
from fastapi.exceptions import RequestValidationError

app=FastAPI(title='TurboBlade Lab',version=core.VERSION,description='Independent research geometry prototype; no CFD performance claims.')
app.include_router(study_router)
app.include_router(ui_bridge.router)

@app.exception_handler(RequestValidationError)
@app.exception_handler(ValidationError)
async def contract_error(request,exc):
    return JSONResponse({'detail':[{k:e[k] for k in ('loc','msg','type')} for e in exc.errors()]},status_code=422)

app.add_middleware(TrustedHostMiddleware,allowed_hosts=['127.0.0.1','localhost','testserver'])
@app.middleware('http')
async def local_only(request:Request,call_next):
    origin=request.headers.get('origin')
    if origin and origin not in ('http://127.0.0.1:8765','http://localhost:8765','http://testserver'):
        return JSONResponse({'detail':'Cross-origin requests are disabled'},status_code=403)
    try: length=int(request.headers.get('content-length','0'))
    except ValueError: return JSONResponse({'detail':'Invalid Content-Length'},status_code=400)
    if length>1_000_000:
        return JSONResponse({'detail':'Request too large'},status_code=413)
    response=await call_next(request)
    response.headers['X-Content-Type-Options']='nosniff'
    response.headers['Cache-Control']='no-store'
    return response
@app.exception_handler(core.DesignError)
async def design_error(request,exc):return JSONResponse({'detail':str(exc)},status_code=422)

class SaveBody(BaseModel):
    model_config=ConfigDict(extra='forbid')
    design:dict[str,Any]
    reason:str=Field(default='web editor',max_length=500)
class PatchBody(BaseModel):
    model_config=ConfigDict(extra='forbid')
    design_id:str
    changes:list[dict[str,Any]]
    reason:str=Field(default='web patch',max_length=500)
class ExportBody(BaseModel):
    model_config=ConfigDict(extra='forbid')
    design_id:str
    kind:str='blade'
@app.get('/')
def index():return FileResponse(service.ROOT/'TurboBlade_Lab.html',media_type='text/html')
@app.get('/api/health')
def health():return {'ok':True,'version':core.VERSION,'cad_engine':'CadQuery/OpenCascade','llm_included':False,'workspace':str(service.WORKSPACE)}
@app.get('/api/presets')
def presets():return core.PRESETS
@app.post('/api/designs')
def save(body:SaveBody):return service.save_design(body.design,body.reason)
@app.get('/api/designs/{design_id}')
def get(design_id:str):
    d=service.get_design(design_id)
    return {'design_id':design_id,'design':d,'validation':core.validate(d)}
@app.post('/api/patch')
def patch(body:PatchBody):return service.patch_design(body.design_id,body.changes,body.reason)
def preview_design(design:dict)->dict:
    core.validate(design)
    return {k:v.tolist() for k,v in core.sample(design).items()}
@app.post('/api/preview')
def preview(body:SaveBody):return preview_design(body.design)
@app.post('/api/export')
def export(body:ExportBody):
    try:return service.export_design(body.design_id,body.kind)
    except core.DesignError:raise
    except Exception as exc:raise HTTPException(422,detail='CAD export failed: '+str(exc)) from exc
@app.post('/api/clearance')
def clearance(body:SaveBody):
    saved=service.save_design(body.design,body.reason)
    return service.clearance_check(saved['design_id'])

def hydraulics_design(design:dict)->dict:
    from turboblade import hydraulics
    return hydraulics.calculate(design)
@app.post('/api/hydraulics')
def hydraulics_result(body:SaveBody):return hydraulics_design(body.design)
# Registry service commands without an MCP tool share these functions with the routes above.
ui_bridge.LOCAL_SERVICES.update({'design_preview':lambda a:preview_design(a['design']),
                                 'design_hydraulics':lambda a:hydraulics_design(a['design'])})
class FitBody(BaseModel):
    model_config=ConfigDict(extra='forbid')
    design_id:str
    reason:str=Field(default='explicit flow-angle fit',max_length=500)
@app.post('/api/fit-edges')
def fit_edges(body:FitBody):return service.fit_edge_angles(body.design_id,body.reason)
@app.get('/api/artifacts/{job_id}/{filename}')
def artifact(job_id:str,filename:str):
    p=service.artifact_path(job_id,filename)
    return FileResponse(p,filename=p.name if not filename.endswith('.json') else None)

def main():
    import argparse,uvicorn
    p=argparse.ArgumentParser();p.add_argument('--no-browser',action='store_true');args=p.parse_args()
    if not args.no_browser:
        def open_browser():time.sleep(1.5);webbrowser.open('http://127.0.0.1:8765')
        threading.Thread(target=open_browser,daemon=True).start()
    uvicorn.run(app,host='127.0.0.1',port=8765,log_level='info')
if __name__=='__main__':main()
