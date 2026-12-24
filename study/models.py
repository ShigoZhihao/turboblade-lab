"""Strict public contracts. No arbitrary expression evaluation or shell commands."""
from __future__ import annotations
import math
from typing import Any, Literal
from pydantic import BaseModel, ConfigDict, Field, model_validator, field_validator

class StrictModel(BaseModel):
    model_config = ConfigDict(extra='forbid', allow_inf_nan=False)

class Binding(StrictModel):
    path: str = Field(min_length=2, max_length=220, pattern=r'^/')
    operation: Literal['replace', 'add', 'scale'] = 'replace'
    factor: float = 1.0
    offset: float = 0.0

class Variable(StrictModel):
    name: str = Field(pattern=r'^[A-Za-z][A-Za-z0-9_]{0,47}$')
    domain: Literal['geometry','operating'] = 'geometry'
    unit: str = Field(default='', max_length=32)
    kind: Literal['float','int','choice'] = 'float'
    low: float | None = None
    high: float | None = None
    values: list[float | str | bool] | None = Field(default=None, min_length=1, max_length=128)
    levels: int = Field(default=3, ge=2, le=64)
    bindings: list[Binding] = Field(min_length=1, max_length=128)

    @model_validator(mode='after')
    def range_check(self):
        if self.kind == 'choice':
            if not self.values or self.low is not None or self.high is not None:
                raise ValueError('choice requires values, and no low/high')
            if len({repr(v) for v in self.values}) != len(self.values):
                raise ValueError('choice values must be unique')
            if any(b.operation != 'replace' or b.factor != 1 or b.offset != 0 for b in self.bindings):
                raise ValueError('choice bindings must be untransformed replace operations')
        else:
            if self.values is not None or self.low is None or self.high is None or self.low >= self.high:
                raise ValueError('numeric variables need low < high and no values')
            if self.kind == 'int' and (int(self.low) != self.low or int(self.high) != self.high):
                raise ValueError('integer bounds must be integers')
        return self

class LinearConstraint(StrictModel):
    name: str = Field(min_length=1, max_length=100)
    coefficients: dict[str, float] = Field(min_length=1, max_length=48)
    relation: Literal['le','ge','eq'] = 'le'
    rhs: float
    tolerance: float = Field(default=1e-10, ge=0, le=1)

class CadOptions(StrictModel):
    kind: Literal['blade','set','row','envelope','assembly','fluid','fluid_sector',
                  'periodic_fluid','periodic_solid','periodic_both','full_fluid','full_solid','full_both'] = 'blade'
    timeout_seconds: int = Field(default=180, ge=5, le=3600)

class StudySpec(StrictModel):
    name: str = Field(default='New study', min_length=1, max_length=120)
    method: Literal['lhs','random','sobol','grid','manual'] = 'lhs'
    samples: int = Field(default=16, ge=1, le=1024)
    seed: int = Field(default=2026, ge=0, le=2147483647)
    variables: list[Variable] = Field(default_factory=list, max_length=48)
    constraints: list[LinearConstraint] = Field(default_factory=list, max_length=64)
    manual_points: list[dict[str,Any]] | None = Field(default=None, max_length=1024)
    operating: dict[str,Any] = Field(default_factory=dict)
    simulation: dict[str,Any] = Field(default_factory=dict)
    cad: CadOptions = Field(default_factory=CadOptions)

    @model_validator(mode='after')
    def check_spec(self):
        names = [v.name for v in self.variables]
        if len(set(names)) != len(names):
            raise ValueError('Variable names must be unique')
        occupied = set()
        for v in self.variables:
            for b in v.bindings:
                key=(v.domain,b.path)
                if key in occupied: raise ValueError('Each target can have only one binding: '+b.path)
                occupied.add(key)
        for c in self.constraints:
            for k in c.coefficients:
                if k not in names: raise ValueError('Constraint references unknown variable '+k)
                if next(v.kind for v in self.variables if v.name==k)=='choice':
                    raise ValueError('Linear constraints require numeric variables')
        if self.method=='manual':
            if not self.manual_points: raise ValueError('manual_points required')
            if len(self.manual_points)!=self.samples: raise ValueError('samples must equal manual point count')
        elif self.manual_points is not None: raise ValueError('manual_points is only valid for manual DOE')
        if self.method=='sobol' and self.samples & (self.samples-1):
            raise ValueError('Sobol samples must be a power of two')
        if not self.variables and self.samples != 1: raise ValueError('No variables: use one baseline sample')
        return self

class ProjectInput(StrictModel):
    name: str = Field(min_length=1, max_length=120)
    design: dict[str,Any]
    description: str = Field(default='', max_length=3000)

class StartJob(StrictModel):
    study_id: str
    request_key: str = Field(pattern=r'^[A-Za-z0-9_-]{1,80}$')
    max_cases: int = Field(default=32, ge=1, le=1024)
    retry_failed: bool = False

class RecordResult(StrictModel):
    case_index: int = Field(ge=0)
    source: Literal['external_cfd','fixture']
    status: Literal['PASS','FAIL']
    solver: str = Field(min_length=1,max_length=80)
    solver_version: str = Field(min_length=1,max_length=80)
    template_digest: str = Field(pattern=r'^[0-9a-f]{64}$')
    metrics: dict[str,float] = Field(default_factory=dict)
    units: dict[str,str] = Field(default_factory=dict)
    checks: dict[str,bool] = Field(min_length=1)
    # Files are staged by the user under workspace/incoming, not arbitrary paths.
    files: list[str] = Field(default_factory=list,max_length=64)
    notes: str = Field(default='',max_length=2000)

    @model_validator(mode='after')
    def check_result(self):
        if set(self.metrics) != set(self.units): raise ValueError('Every metric requires an explicit unit')
        if self.status=='PASS' and (not self.checks or not all(self.checks.values())):
            raise ValueError('PASS requires all supplied quality checks to pass')
        return self

class DatasetRequest(StrictModel):
    seed: int = Field(default=2026,ge=0,le=2147483647)
    train_fraction: float = Field(default=0.7,gt=0,lt=1)
    validation_fraction: float = Field(default=0.15,ge=0,lt=1)

    @model_validator(mode='after')
    def check_fractions(self):
        if self.train_fraction+self.validation_fraction>=1:
            raise ValueError('Reserve a nonzero test fraction')
        return self
