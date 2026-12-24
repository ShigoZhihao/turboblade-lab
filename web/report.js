/* Page outputs that are pure functions of a design: no DOM and no network.
   compareSeries: the curves of the working design and of the comparison design as two named sets; overlaySeries adds them to the series of one plot.
   reportHTML: one self-contained HTML report (inline CSS and SVG; images only as data URIs).
   Callers pass the geometry and hydraulics modules, so the same code runs in the page and in Node. */
(function(root){'use strict';
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(x,n=3)=>typeof x==='number'&&Number.isFinite(x)?Number(x.toFixed(n)).toString():'-';
/* Overlay of two designs in one plot. work and comp are lists of curves {key, data}; only keys that both lists have
   are kept, so the two sets name the same curves. One key: labels "Working design" and "Comparison design";
   more keys: the key name (keyName(key)) follows the label. */
function compareSeries(work,comp,keyName=k=>k){
 let keys=work.map(s=>s.key).filter(k=>comp.some(c=>c.key===k)),many=keys.length>1,out=[];
 for(let [role,list,title] of [['working',work,'Working design'],['comparison',comp,'Comparison design']])
  for(let k of keys){let s=list.find(c=>c.key===k);out.push({role,key:k,label:many?title+', '+keyName(k):title,data:s.data})}
 return out;
}
/* Add the comparison design to the series list of one plot. work: [{key, series}], where series is an entry of the list;
   it keeps its colour and gets the compareSeries label. comp: [{key, data}]. Each comparison curve is added with style. */
function overlaySeries(series,work,comp,style,keyName){let at=new Map(work.map(w=>[w.key,w.series]));
 for(let s of compareSeries(work.map(w=>({key:w.key,data:w.series.data})),comp,keyName)){if(s.role==='working')at.get(s.key).label=s.label;else series.push({...style,data:s.data,label:s.label})}
 return series}

/* Velocity triangle of one station as inline SVG: U from the origin, C to (Cu, Cm), W from U to (Cu, Cm). m/s, +theta right. */
function triangleSVG(st,title,id){
 let xs=[0,st.U_ms,st.Cu_ms],ys=[0,st.Cm_ms],x0=Math.min(...xs),x1=Math.max(...xs),y1=Math.max(...ys,1e-9),w=260,h=150,pad=22,
  sc=Math.min((w-2*pad)/Math.max(x1-x0,1e-9),(h-2*pad-14)/y1),P=(x,y)=>[pad+(x-x0)*sc,h-pad-y*sc].map(v=>v.toFixed(1));
 const line=(a,b,col,label)=>{let p=P(...a),q=P(...b);return '<line x1="'+p[0]+'" y1="'+p[1]+'" x2="'+q[0]+'" y2="'+q[1]+'" stroke="'+col+'" stroke-width="2.2" marker-end="url(#'+id+col.slice(1)+')"/><text x="'+((+p[0]+ +q[0])/2+4)+'" y="'+((+p[1]+ +q[1])/2-4)+'" fill="'+col+'" font-size="13" font-weight="bold">'+label+'</text>'};
 let cols=['#1f5fa8','#c0392b','#2e7d32'];
 return '<svg viewBox="0 0 '+w+' '+h+'" width="'+w+'" height="'+h+'" role="img" aria-label="'+esc(title)+'"><defs>'+cols.map(c=>'<marker id="'+id+c.slice(1)+'" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0 L8,4 L0,8 Z" fill="'+c+'"/></marker>').join('')+'</defs>'
  +'<text x="6" y="14" font-size="12">'+esc(title)+'</text>'+line([0,0],[st.U_ms,0],cols[0],'U')+line([0,0],[st.Cu_ms,st.Cm_ms],cols[1],'C')+line([st.U_ms,0],[st.Cu_ms,st.Cm_ms],cols[2],'W')+'</svg>';
}
const table=(head,rows)=>'<table><tr>'+head.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr>'+rows.map(r=>'<tr>'+r.map(c=>'<td>'+esc(c)+'</td>').join('')+'</tr>').join('')+'</table>';
const pairs=rows=>'<table class="kv">'+rows.map(([k,v])=>'<tr><th>'+esc(k)+'</th><td>'+esc(v)+'</td></tr>').join('')+'</table>';

// Every reference that the browser would load or follow: src, href, srcset, url(...), @import. Allowed: "#..." and "data:".
function externalRefs(html){
 let found=[],re=/\b(?:src|href|srcset|xlink:href|action|poster)\s*=\s*["']?([^"'\s>]*)|url\(\s*["']?([^"')]*)|@import\s+["']?([^"';\s]*)/gi,m;
 while((m=re.exec(html))){let v=(m[1]??m[2]??m[3]??'').trim();if(!(v.startsWith('#')||/^data:/i.test(v)))found.push(v)}
 return found;
}

/* One-file HTML report. opts: {B, H, title, generated, images:[{title, data_url}]}. Only PNG data URIs are kept as images.
   The page has no script and no reference outside the file; reportHTML refuses to return a page that has one. */
function reportHTML(d,opts){
 let B=opts.B,H=opts.H,check=B.validate(d),flow=H.calculate(d),g=B.sample(d,0),info=B.analysis(d,g),dp=d.design_point,body=[];
 body.push('<h1>'+esc(d.name)+'</h1><p class="meta">'+esc(opts.title||'Design report')+(opts.generated?' | '+esc(opts.generated):'')+'</p>');
 body.push('<h2>Design summary</h2>'+pairs([['Machine',d.machine+' / '+d.configuration],['Blade count',String(d.blade_count)],['Splitters',String(d.splitters.length)],
  ['Layers (span)',d.layers.map(v=>fmt(100*v,1)+' %').join(', ')],['Definition mode',d.mode],['Samples (chord x span)',d.chord_samples+' x '+(d.output_layers?d.output_layers.length:d.span_samples)],
  ['Inlet / outlet extension',fmt(d.extensions[0],2)+' / '+fmt(d.extensions[1],2)+' mm'],['Minimum sampled channel gap',fmt(check.gap)+' mm'],
  ['Approximate pitch margin',fmt(check.pitch)+' mm'],['Maximum thickness',fmt(check.maxT)+' mm'],['Sampled blade surface area',fmt(info.sampled_blade_surface_area_mm2,1)+' mm2']]));
 body.push('<h2>Blade sections (main blade)</h2>'+table(['Span %','Beta LE','Beta TE','Theta LE','Theta TE','M [mm]','Max t [mm]'],
  info.rows.map(r=>[fmt(100*r.span,1),fmt(r.beta_le,2),fmt(r.beta_te,2),fmt(r.theta_le,2),fmt(r.theta_te,2),fmt(r.meridional_length,2),fmt(r.max_thickness,3)]))+'<p class="note">Angles in deg. Beta is signed from the meridional direction.</p>');
 body.push('<h2>Design point and velocity triangles</h2>');
 if(flow.status==='DISABLED')body.push('<p>The design point calculation is off for this design.</p>');
 else if(flow.status==='REFUSED')body.push('<p>Calculation refused: '+esc(flow.message)+'</p>');
 else{
  let gs=flow.gas,kv=[['Status',flow.status+(dp.example_only?' (example values)':' (user values)')],['Speed',fmt(dp.speed_rpm,1)+' rpm'],['Assumed eta',fmt(dp.eta_h,3)]];
  if(gs)kv.push(['Mass flow',fmt(gs.mass_flow_kgs,4)+' kg/s'],['Total pressure ratio',fmt(gs.total_pressure_ratio,4)]);
  else kv.push(['Flow',fmt(dp.flow_m3s,5)+' m3/s'],['Target / implied head',fmt(flow.target_head_m,3)+' / '+fmt(flow.implied_head_m,3)+' m']);
  kv.push(['Euler work to fluid',fmt(flow.euler_work_to_fluid_Jkg,2)+' J/kg'],['Rotor power to fluid',fmt(flow.rotor_power_to_fluid_W/1000,3)+' kW']);
  body.push(pairs(kv));
  body.push('<div class="tri">'+flow.layers.map((row,j)=>['le','te'].map(k=>'<figure>'+triangleSVG(row[k],k.toUpperCase()+' | span '+fmt(100*row.span,1)+' %','t'+j+k)+'</figure>').join('')).join('')+'</div>');
  body.push(table(['Span %','Edge','U','Cm','Cu','|C|','|W|','Alpha','Beta flow','Beta metal'],flow.layers.flatMap(row=>['le','te'].map(k=>{let s=row[k];
   return[fmt(100*row.span,1),k.toUpperCase(),fmt(s.U_ms,2),fmt(s.Cm_ms,2),fmt(s.Cu_ms,2),fmt(s.C_ms,2),fmt(s.W_ms,2),fmt(s.alpha_meridional_deg,1),fmt(s.beta_meridional_deg,1),fmt(s.metal_beta_meridional_deg,1)]})))
   +'<p class="note">Speeds in m/s, angles in deg from the meridional direction. Assumed one-dimensional design point, not a flow simulation.</p>');
  if(flow.warnings&&flow.warnings.length)body.push('<ul>'+flow.warnings.map(w=>'<li>'+esc(w)+'</li>').join('')+'</ul>');
 }
 let images=(opts.images||[]).filter(i=>/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(i.data_url));
 if(images.length)body.push('<h2>Plots</h2>'+images.map(i=>'<figure class="plot"><img alt="'+esc(i.title)+'" src="'+i.data_url+'"><figcaption>'+esc(i.title)+'</figcaption></figure>').join(''));
 body.push('<p class="note">Sampled geometry and an assumed design point. The report does not prove manufacturability, mesh quality or achieved performance.</p>');
 let css='body{font:14px Arial,Helvetica,sans-serif;color:#1d232b;background:#fff;margin:24px auto;max-width:1100px;padding:0 16px}h1{font-size:22px;margin:0}h2{font-size:17px;margin:26px 0 8px;border-bottom:1px solid #ccd3db}'
  +'.meta,.note{color:#5b6673;font-size:12px}table{border-collapse:collapse;margin:6px 0}th,td{border:1px solid #ccd3db;padding:3px 8px;text-align:right}th{background:#eef1f4}.kv th{text-align:left}.kv td{text-align:left}'
  +'.tri{display:flex;flex-wrap:wrap;gap:8px}figure{margin:0}.plot{margin:10px 0}.plot img{max-width:100%;border:1px solid #ccd3db}figcaption{font-size:12px;color:#5b6673}@media print{h2{break-after:avoid}figure{break-inside:avoid}}';
 let html='<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+esc(d.name)+' - report</title><style>'+css+'</style></head><body>\n'+body.join('\n')+'\n</body></html>\n';
 let ext=externalRefs(html);if(ext.length)throw Error('The report would load an outside resource: '+ext[0]);
 return html;
}
root.TBReport={compareSeries,overlaySeries,triangleSVG,externalRefs,reportHTML};
if(typeof module!=='undefined')module.exports=root.TBReport;
})(typeof window!=='undefined'?window:globalThis);
