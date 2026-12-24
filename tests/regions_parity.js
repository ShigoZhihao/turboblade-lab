// Passage-region parity helper for tests/study/test_passage_regions.py.
// Reads a JSON list of designs (file path in argv[2]) and prints, per design, the JS default regions,
// the full JS validation result or error message, and for designs with regions the region validation
// result or error message and the 81 samples and derivatives of each side.
'use strict';
const fs=require('fs'),path=require('path');
require(path.join(__dirname,'..','web','presets.js'));
const B=require(path.join(__dirname,'..','web','geometry.js'));
const designs=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const out=designs.map(d=>{
 const r={};
 try{r.default=B.regionsDefault(d)}catch(e){r.default_error=e.message}
 try{B.validate(d);r.valid=true}catch(e){r.valid=false;r.error=e.message}
 if(d.passage_regions){
  try{B.regionsValidate(d);r.regions_valid=true}catch(e){r.regions_valid=false;r.regions_error=e.message}
  r.sides={};
  try{for(const end of ['inlet','outlet'])for(const wall of ['hub','shroud'])
   r.sides[end+'_'+wall]={samples:B.regionSample(d,end,wall,81),derivative:B.regionSample(d,end,wall,81,d.passage_regions,true)}}
  catch(e){r.sample_error=e.message}
 }
 return r;
});
process.stdout.write(JSON.stringify(out));
