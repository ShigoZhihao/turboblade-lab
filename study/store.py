"""SQLite-backed, cross-process storage shared by HTTP, CLI, MCP and workers.

One local workstation/workspace. SQLite is not a distributed cluster scheduler.
Every job transition is transactional. Read tools do not recover or mutate jobs.
"""
from __future__ import annotations
from contextlib import contextmanager
import json
import re
import sqlite3
import time
from pathlib import Path
from turboblade import service
from turboblade import blade_core as core
from .planning import clean_json

SCHEMA='''
CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY, body TEXT NOT NULL, created REAL NOT NULL);
CREATE TABLE IF NOT EXISTS studies(id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), body TEXT NOT NULL, created REAL NOT NULL);
CREATE TABLE IF NOT EXISTS cases(study_id TEXT NOT NULL REFERENCES studies(id), idx INTEGER NOT NULL, status TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(study_id,idx));
CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, study_id TEXT NOT NULL REFERENCES studies(id), request_key TEXT NOT NULL, status TEXT NOT NULL, cancel INTEGER NOT NULL DEFAULT 0, heartbeat REAL NOT NULL, body TEXT NOT NULL, UNIQUE(study_id,request_key));
CREATE TABLE IF NOT EXISTS cache(id TEXT PRIMARY KEY, body TEXT NOT NULL, created REAL NOT NULL);
CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY AUTOINCREMENT, study_id TEXT, job_id TEXT, event TEXT NOT NULL, body TEXT NOT NULL, created REAL NOT NULL);
CREATE TABLE IF NOT EXISTS results(id TEXT PRIMARY KEY, study_id TEXT NOT NULL REFERENCES studies(id), idx INTEGER NOT NULL, body TEXT NOT NULL, created REAL NOT NULL);
CREATE INDEX IF NOT EXISTS idx_events_study ON events(study_id,seq);
CREATE INDEX IF NOT EXISTS idx_cases_status ON cases(study_id,status);
'''

def workspace()->Path:
    p=service.WORKSPACE/'study';p.mkdir(parents=True,exist_ok=True);return p

def connect():
    c=sqlite3.connect(workspace()/'study.sqlite3',timeout=30,isolation_level=None)
    c.row_factory=sqlite3.Row
    c.execute('PRAGMA busy_timeout=30000')
    c.execute('PRAGMA foreign_keys=ON')
    c.execute('PRAGMA journal_mode=WAL')
    c.executescript(SCHEMA)
    return c

@contextmanager
def transaction():
    c=connect()
    try:
        c.execute('BEGIN IMMEDIATE');yield c;c.execute('COMMIT')
    except Exception:
        if c.in_transaction:c.execute('ROLLBACK')
        raise
    finally:c.close()

@contextmanager
def read_connection():
    c=connect()
    try:yield c
    finally:c.close()

def dump(obj)->str:return json.dumps(clean_json(obj),separators=(',',':'),ensure_ascii=True)
def load(text):return json.loads(text)

def checked_id(value:str,length=64)->str:
    if not isinstance(value,str) or not re.fullmatch('[0-9a-f]{'+str(length)+'}',value):
        raise core.DesignError('Invalid identifier')
    return value

def event(c,event_name,details,study_id=None,job_id=None):
    c.execute('INSERT INTO events(study_id,job_id,event,body,created) VALUES(?,?,?,?,?)',
              (study_id,job_id,event_name,dump(details),time.time()))

def get_project(project_id)->dict:
    checked_id(project_id)
    with read_connection() as c:r=c.execute('SELECT body FROM projects WHERE id=?',(project_id,)).fetchone()
    if not r:raise core.DesignError('Project not found')
    return load(r['body'])

def get_study(study_id)->dict:
    checked_id(study_id)
    with read_connection() as c:
        r=c.execute('SELECT body FROM studies WHERE id=?',(study_id,)).fetchone()
        if not r:raise core.DesignError('Study not found')
        counts={x['status']:x['n'] for x in c.execute('SELECT status,COUNT(*) n FROM cases WHERE study_id=? GROUP BY status',(study_id,))}
        n=c.execute('SELECT COUNT(*) FROM results WHERE study_id=?',(study_id,)).fetchone()[0]
    return {**load(r['body']),'status_counts':counts,'result_records':n}

def get_case(study_id,index)->dict:
    checked_id(study_id)
    if type(index) is not int or index<0:raise core.DesignError('Invalid case index')
    with read_connection() as c:r=c.execute('SELECT body FROM cases WHERE study_id=? AND idx=?',(study_id,index)).fetchone()
    if not r:raise core.DesignError('Case not found')
    return load(r['body'])

def list_cases(study_id,offset=0,limit=100,include_design=False)->dict:
    checked_id(study_id)
    if type(offset) is not int or type(limit) is not int or offset<0 or not 1<=limit<=200:raise core.DesignError('Invalid pagination')
    get_study(study_id)
    with read_connection() as c:
        total=c.execute('SELECT COUNT(*) FROM cases WHERE study_id=?',(study_id,)).fetchone()[0]
        rows=c.execute('SELECT body FROM cases WHERE study_id=? ORDER BY idx LIMIT ? OFFSET ?',(study_id,limit,offset)).fetchall()
    items=[load(r['body']) for r in rows]
    if not include_design:
        for item in items:item.pop('design',None)
    return {'study_id':study_id,'total':total,'items':items,'next_offset':offset+len(items) if offset+len(items)<total else None}

def get_job(job_id)->dict:
    checked_id(job_id,32)
    with read_connection() as c:r=c.execute('SELECT * FROM jobs WHERE id=?',(job_id,)).fetchone()
    if not r:raise core.DesignError('Job not found')
    return {**load(r['body']),'status':r['status'],'cancel_requested':bool(r['cancel']),'heartbeat':r['heartbeat']}

def write_case(c,study_id,case):
    c.execute('UPDATE cases SET status=?,body=? WHERE study_id=? AND idx=?',
              (case['status'],dump(case),study_id,case['index']))

def list_projects(limit=100):
    if not 1<=limit<=200:raise core.DesignError('Invalid limit')
    with read_connection() as c:
        rows=c.execute('SELECT * FROM projects ORDER BY created DESC LIMIT ?',(limit,)).fetchall()
    return [{'project_id':r['id'],'name':load(r['body'])['name'],'created':r['created']} for r in rows]

def list_studies(project_id=None,limit=100):
    if not 1<=limit<=200:raise core.DesignError('Invalid limit')
    where=' WHERE project_id=?' if project_id else ''
    args=[checked_id(project_id)] if project_id else []
    with read_connection() as c:rows=c.execute('SELECT id FROM studies'+where+' ORDER BY created DESC LIMIT ?',args+[limit]).fetchall()
    return [get_study(r['id']) for r in rows]

def list_events(study_id,after=0,limit=100):
    checked_id(study_id)
    if after<0 or not 1<=limit<=200:raise core.DesignError('Invalid event pagination')
    with read_connection() as c:
        rows=c.execute('SELECT * FROM events WHERE study_id=? AND seq>? ORDER BY seq LIMIT ?', (study_id,after,limit)).fetchall()
    out=[{**dict(r),'body':load(r['body'])} for r in rows]
    return {'items':out,'next_after':out[-1]['seq'] if out else after}


def list_jobs(study_id=None,limit=50):
    if not 1<=limit<=200:raise core.DesignError('Invalid limit')
    where=' WHERE study_id=?' if study_id else ''
    args=[checked_id(study_id)] if study_id else []
    with read_connection() as c:rows=c.execute('SELECT id FROM jobs'+where+' ORDER BY rowid DESC LIMIT ?',args+[limit]).fetchall()
    return [get_job(r['id']) for r in rows]
