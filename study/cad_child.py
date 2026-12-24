"""Isolated, terminable CAD process. Only the parent worker publishes its output."""
from __future__ import annotations
import json
import sys
import traceback
from pathlib import Path
from turboblade import blade_core as core
from turboblade import service


def main(folder:Path):
    request=json.loads((folder/'request.json').read_text())
    try:
        screen=core.validate(request['design'])
        metrics=core.export_step(request['design'],folder/'geometry.step',request['kind'])
        import cadquery as cq
        shape=cq.importers.importStep(str(folder/'geometry.step')).val()
        vertices,triangles=service.tessellate_mm(shape,.25,.16)
        preview={'vertices':[list(v) for v in vertices], 'triangles':[list(t) for t in triangles],
                 'kind':request['kind'],'source':'STEP re-import tessellation','build_id':request['build_id']}
        service.write_json(folder/'preview.json',preview)
        service.write_json(folder/'outcome.json',{'ok':True,'screen':screen,'metrics':metrics})
    except Exception as exc:
        service.write_json(folder/'outcome.json',{'ok':False,'error':str(exc),'error_type':type(exc).__name__})
        traceback.print_exc(file=sys.stderr)
        return 1
    return 0

if __name__=='__main__':
    raise SystemExit(main(Path(sys.argv[1])))
