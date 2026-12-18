import { parseArgs } from 'node:util';
import path from 'node:path';
import { selectAcceptedRun } from './export.mjs';
import { exportProject,publishProject,runProject,validateOutputFolder } from './project-export.mjs';

const root = path.resolve(import.meta.dirname, '..');
const { values } = parseArgs({ options: {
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
  const slowMo = values['slow-mo'] === undefined ? (values.headed ? 600 : 0) : Number(values['slow-mo']);
  if (!Number.isInteger(slowMo) || slowMo < 0 || slowMo > 3000) throw Error('Slow motion must be 0–3000 milliseconds');
  const run = await selectAcceptedRun(root, values.run);
  const folder=validateOutputFolder(values['output-folder']);
  const output = await exportProject(run.dir, run.summary);
  console.log('Accepted run: ' + run.name);
  if(values['export-only']){
    const published=await publishProject(root,run.name,run.summary,folder);
    console.log('Playwright project: '+published.dir);
  }else{
    console.log('Replaying '+run.summary.suite.cases.length+' baseline tests (no Feniks calls).');
    process.exitCode=await runProject(root,output,{headed:values.headed,slowMo});
  }
} catch (error) {
  console.error('Replay/export failed: ' + error.message);
  process.exitCode = 1;
}
