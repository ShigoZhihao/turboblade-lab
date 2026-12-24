"""Regenerate public JSON Schemas and MCP discovery catalog from actual code."""
from pathlib import Path
import json,sys
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT))
from study.models import ProjectInput,StudySpec,StartJob,RecordResult,DatasetRequest
from turboblade.version import APP_VERSION
import mcp_server
out=ROOT/'schemas';out.mkdir(exist_ok=True)
for name,model in [('project',ProjectInput),('study',StudySpec),('job',StartJob),('external-result',RecordResult),('dataset-request',DatasetRequest)]:
    (out/(name+'.json')).write_text(json.dumps(model.model_json_schema(),indent=2),encoding='utf-8')
(out/'mcp-tools.json').write_text(json.dumps({'app_version':APP_VERSION,'tools':mcp_server.TOOLS,'resources':mcp_server.RESOURCES,'resource_templates':mcp_server.TEMPLATES,'prompts':mcp_server.PROMPTS},indent=2),encoding='utf-8')
print('Exported schemas and',len(mcp_server.TOOLS),'MCP tool definitions.')
