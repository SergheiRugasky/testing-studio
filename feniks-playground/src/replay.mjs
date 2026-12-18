import { parseArgs } from 'node:util';
import path from 'node:path';
import fs from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {validateDestination} from './destination.mjs';
import { selectAcceptedRun } from './export.mjs';
import { exportProject,publishProject,publishExternalProject,runProject,validateOutputFolder } from './project-export.mjs';

const root = path.resolve(import.meta.dirname, '..');
const { values } = parseArgs({ options: {
  destination:{type:'string'},
  'approved-root':{type:'string'},
  'output-folder': {type:'string',default:'default'},
  run: { type: 'string' },
  headed: { type: 'boolean', default: false },
  'slow-mo': { type: 'string' },
  'export-only': { type: 'boolean', default: false },
  help: { type: 'boolean', short: 'h', default: false }
} });
if (values.help) {
  console.log('npm run ai:replay -- [--run TIMESTAMP] [--headed] [--slow-mo MS]');
  console.log('npm run ai:export -- [--run TIMESTAMP] [--output-folder NAME]');
  process.exit(0);
}
try {
  if(Boolean(values.destination)!==Boolean(values['approved-root'])||(values.destination&&!values['export-only']))throw Error('Destination requires export-only and an approved root');
  const slowMo = values['slow-mo'] === undefined ? (values.headed ? 600 : 0) : Number(values['slow-mo']);
  if (!Number.isInteger(slowMo) || slowMo < 0 || slowMo > 3000) throw Error('Slow motion must be 0–3000 milliseconds');
  const run = await selectAcceptedRun(root, values.run);
  const folder=validateOutputFolder(values['output-folder']);
  const output = await exportProject(run.dir, run.summary);
  console.log('Accepted run: ' + run.name);
  if(values['export-only']){
    if(values.destination){
      let delivery;
      try{
        await validateDestination(root,values.destination,values['approved-root'],run.name);
        const published=await publishExternalProject(root,run.name,run.summary,values.destination,values['approved-root']);
        delivery={status:'exported',destination:values.destination,output:published.dir};
        console.log('Playwright project: '+published.dir);
      }catch(error){
        delivery={status:'failed',destination:values.destination,error:String(error.message)};
        throw error;
      }finally{
        await fs.writeFile(path.join(run.dir,'delivery-'+Date.now()+'-'+randomUUID()+'.json'),JSON.stringify(delivery,null,2)+'\n',{flag:'wx'});
      }
    }else{
      const published=await publishProject(root,run.name,run.summary,folder);
      console.log('Playwright project: '+published.dir);
    }
  }else{
    console.log('Replaying '+run.summary.suite.cases.length+' baseline tests (no Feniks calls).');
    process.exitCode=await runProject(root,output,{headed:values.headed,slowMo});
  }
} catch (error) {
  console.error('Replay/export failed: ' + error.message);
  process.exitCode = 1;
}
