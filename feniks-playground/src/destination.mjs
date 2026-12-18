import fs from 'node:fs/promises';
import {constants} from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

export const RUN_ID=/^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z$/;
const reserved=/^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\.|$)/i;
const blocked=new Set(['.git','node_modules','.opencode','.auth']);
const windows=process.platform==='win32';
function contained(root,target) {
  const relative=path.relative(root,target);
  return relative===''||(!path.isAbsolute(relative)&&relative!=='..'&&!relative.startsWith('..'+path.sep));
}
function normalizeLocalPath(value) {
  assert(typeof value==='string'&&value.length<=2048&&path.isAbsolute(value),'Choose an absolute local directory');
  if(windows)assert(/^[a-z]:[\\/]/i.test(value),'Network and device paths are not supported');
  const parsed=path.parse(value);
  for(const part of value.slice(parsed.root.length).split(windows?/[\\/]/:/\//).filter(Boolean)){
    assert(part!=='.'&&part!=='..'&&!blocked.has(part.toLowerCase()),'Unsafe directory segment');
    if(windows)assert(!reserved.test(part)&&!/[<>:"|?*\x00-\x1f]|[. ]$/.test(part),'Invalid Windows directory segment');
  }
  return path.resolve(value);
}
async function realDirectory(normalized) {
  let current=path.parse(normalized).root;
  for(const part of normalized.slice(current.length).split(path.sep).filter(Boolean)){
    current=path.join(current,part);
    const info=await fs.lstat(current);
    assert(info.isDirectory()&&!info.isSymbolicLink(),'Directory links and non-directories are not supported');
    assert(path.relative(current,await fs.realpath(current))==='','Directory aliases and links are not supported');
  }
  return normalized;
}
export async function validateDestination(engineRoot,destination,approvedRoot,runId) {
  assert(RUN_ID.test(runId),'Invalid run ID');
  const root=normalizeLocalPath(approvedRoot);
  const target=normalizeLocalPath(destination);
  assert(contained(root,target),'Destination is outside the approved output root');
  const engine=path.resolve(engineRoot);
  assert(!contained(engine,target)||contained(path.join(engine,'artifacts','exports'),target),'Engine source and run artifacts are protected');
  await realDirectory(root);
  await realDirectory(target);
  await fs.access(target,constants.W_OK);
  const output=path.join(target,runId);
  try { await fs.lstat(output); throw Error('Run destination already exists; choose a different folder'); }
  catch(error) { if(error.code!=='ENOENT')throw error; }
  return output;
}
