// Runner-cone parity helper for tests/study/test_runner_cone.py.
// Reads a JSON list of designs (file path in argv[2]) and prints, per design, the JS cone samples
// and derivatives (121), the default cone, and the validation result or error message.
'use strict';
const fs=require('fs'),path=require('path');
require(path.join(__dirname,'..','web','presets.js'));
const B=require(path.join(__dirname,'..','web','geometry.js'));
const designs=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const out=designs.map(d=>{
 const r={};
 try{r.default=B.coneDefault(d)}catch(e){r.default_error=e.message}
 if(d.runner_cone){
  try{B.coneValidate(d);r.valid=true}catch(e){r.valid=false;r.error=e.message}
  try{r.samples=B.coneSample(d,121);r.derivative=B.coneSample(d,121,d.runner_cone,true)}catch(e){r.sample_error=e.message}
 }
 return r;
});
process.stdout.write(JSON.stringify(out));
