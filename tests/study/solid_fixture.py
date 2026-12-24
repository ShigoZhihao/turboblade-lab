"""Test helper: add explicit hub and shroud solids (start shapes) to a design.
Importable from tests in tests/study because that folder has no __init__.py (pytest puts it on sys.path)."""
import copy
from turboblade import blade_core as core
from turboblade import wall_solids as ws

def with_solids(d,hub=True,shroud='auto'):
    """Copy of d with hub_solid = the hub start shape (hub=True) and shroud_solid = the shroud start shape
    (shroud=True, or shroud='auto' when manufacturing.clearance.shroud_mm == 0, as the old band default)."""
    out=copy.deepcopy(d)
    for k in ws.KEYS:out.pop(k,None)
    if hub:out['hub_solid']=ws.default(out,'hub')
    if shroud=='auto':shroud=core.normalize(out)['manufacturing']['clearance']['shroud_mm']==0
    if shroud:out['shroud_solid']=ws.default(out,'shroud')
    return out
