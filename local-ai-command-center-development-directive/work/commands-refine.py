from pathlib import Path
p=Path('outputs/app/server/app.ts');s=p.read_text()
s=s.replace("if(name==='handoff')return reply('Use Export JSON / Export Markdown or Import handoff in the project toolbar. Imports require backend approval.');", "if(name==='handoff'){const format=args||'json';if(!['json','markdown'].includes(format))throw new Error('Usage: /handoff [json|markdown]; use Import handoff for reviewed imports');const h=exportHandoff(store,project);reply(`Handoff exported as ${format}. Imported instructions never grant permissions.`);return {download:{name:`handoff.${format==='json'?'json':'md'}`,mime:format==='json'?'application/json':'text/markdown',content:format==='json'?JSON.stringify(h,null,2):markdownHandoff(h)}};}")
s=s.replace("id,project)??{id,error:'Run not found'}", "id,project)?{...store.get('SELECT id,model,status,created FROM runs WHERE id=? AND project_id=?',id,project),response:store.all(\"SELECT payload FROM events WHERE run_id=? AND project_id=? AND type='model.delta' ORDER BY seq\",id,project).map(e=>JSON.parse(e.payload).text).join('')}:{id,error:'Run not found'}")
# Only reports and audits refer to genuine stored state, never model-produced execution claims.
s=s.replace("if(name==='audit'||name==='report')return reply({runs:", "if(name==='audit'||name==='report')return reply({evidence:readEvidence(store),runs:")
p.write_text(s)
