import { mkdirSync, writeFileSync, appendFileSync } from 'node:fs';
const keys=['SYNTAX','PROTOCOL','BUILD','INSTALL','BROWSER_INSTALL','MEDIA','VISUAL_OFFLINE'];
const status=Object.fromEntries(keys.map(k=>[k,process.env['QA_'+k]||'not-run']));
const report={schema:1,commit:process.env.GITHUB_SHA||'local',run:process.env.GITHUB_RUN_ID||'local',attempt:process.env.GITHUB_RUN_ATTEMPT||'local',runner:process.env.RUNNER_OS||process.platform,arch:process.arch,node:process.version,recordedAt:new Date().toISOString(),gates:status,allRequiredPassed:keys.every(k=>status[k]==='success'),physicalDeviceValidation:'not measured by CI'};
const md=['# LUMEN QA Lab — execução', '', 'Commit: '+report.commit,'Run: '+report.run+' (attempt '+report.attempt+')','Ambiente: '+report.runner+' / '+report.arch+' / '+report.node,'','| Portão | Resultado |','|---|---|',...keys.map(k=>'| '+k+' | '+status[k]+' |'),'','Todos os portões automatizados aprovados: '+(report.allRequiredPassed?'sim':'não'),'','Aparelhos físicos, bateria, temperatura, segurança pós-quântica e liquidação offline não são certificados por esta execução. Consulte docs/QA-CHECKLIST.md.',''].join('\n');
mkdirSync('qa-report',{recursive:true});writeFileSync('qa-report/run.json',JSON.stringify(report,null,2)+'\n');writeFileSync('qa-report/run.md',md);
if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,md+'\n');
console.log(md);
