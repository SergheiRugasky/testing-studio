import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

import config from '../opencode.json' with { type: 'json' };
export const AGENTS = Object.keys(config.agent);
const stripAnsi = s => s.replace(/\x1b\[[0-9;]*m/g,'');
export function checkPermissions(output) {
  const clean = stripAnsi(output);
  for (const name of AGENTS) {
    const regex = new RegExp('^'+name+' \\(primary\\)\\s*(\\[[\\s\\S]*?^[ \\t]*\\])','m');
    const match = clean.match(regex);
    assert(match, 'Missing primary agent: '+name);
    const rules = JSON.parse(match[1]);
    const index = rules.findLastIndex(r => r.permission==='*' && r.pattern==='*' && r.action==='deny');
    assert(index>=0, 'No deny-by-default rule for '+name);
    for(const r of rules.slice(index+1)) {
      if(r.action==='deny') continue;
      assert(r.permission==='external_directory' && r.action==='allow' &&
        /[\\/]opencode[\\/]tool-output[\\/]\*$/.test(r.pattern),
        'Unexpected effective permission for '+name+': '+JSON.stringify(r));
    }
  }
}
export function parseEvents(raw) {
  const events = raw.trim().split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line));
  assert(events.length, 'Empty model output');
  for(const e of events) {
    assert(['step_start','text','step_finish'].includes(e.type) && e.part?.type!=='tool', 'Unexpected event: '+e.type);
  }
  const last = events.at(-1);
  assert(last.type==='step_finish' && last.part?.reason==='stop', 'Incomplete AI response');
  const text = events.filter(e=>e.type==='text').map(e=>e.part.text).join('\n').trim();
  const body = text.replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'');
  const tokens = events.filter(e=>e.type==='step_finish').map(e=>e.part.tokens ?? {});
  return {value:JSON.parse(body),tokens};
}
function runProcess(command,args,root,timeoutMs) {
  return new Promise((resolve,reject)=>{
    const child = spawn(command,args,{cwd:root,shell:false,windowsHide:true,stdio:['ignore','pipe','pipe']});
    const chunks = {stdout:[],stderr:[]}; let size=0; let aborted=false;
    const timer=setTimeout(()=>{aborted=true;child.kill();},timeoutMs);
    for(const stream of ['stdout','stderr']) child[stream].on('data',data=>{
      size+=data.length;
      if(size>4*1024*1024){aborted=true;child.kill();return;}
      chunks[stream].push(data);
    });
    child.on('error',e=>{clearTimeout(timer);reject(e);});
    child.on('close',(code,signal)=>{
      clearTimeout(timer);
      resolve({code,signal,aborted,stdout:Buffer.concat(chunks.stdout).toString('utf8'),stderr:Buffer.concat(chunks.stderr).toString('utf8')});
    });
  });
}
export function createFeniks({root,dir,model,reviewModel,timeoutMs=300000}) {
  const command = process.platform==='win32'?'opencode.exe':'opencode';
  let index=0;
  const usage=[];
  return {
    usage,
    async preflight(){
      const r=await runProcess(command,['agent','list'],root,30000);
      await fs.writeFile(path.join(dir,'permissions.txt'),r.stdout+'\n'+r.stderr);
      assert(r.code===0 && !r.aborted,'Could not inspect effective Feniks permissions');
      checkPermissions(r.stdout);
    },
    async call(role,prompt){
      assert(AGENTS.includes(role),'Unknown role');
      assert(prompt.length<20000,'Prompt exceeds bounded input budget');
      const selected=(role.endsWith('review')||role==='lab-failure-analyst')?reviewModel:model;
      const name=String(++index).padStart(2,'0')+'-'+role;
      console.log('  Agent: '+role+' ['+selected+']');
      const started=Date.now();
      const heartbeat=setInterval(()=>console.log('  Waiting for '+role+' ('+Math.floor((Date.now()-started)/1000)+'s)'),15000);
      let r;
      try {r=await runProcess(command,['run','--agent',role,'--model',selected,'--format','json',prompt],root,timeoutMs);}
      finally {clearInterval(heartbeat);}
      console.log('  Agent finished in '+((Date.now()-started)/1000).toFixed(1)+'s');
      await fs.writeFile(path.join(dir,name+'.jsonl'),r.stdout);
      await fs.writeFile(path.join(dir,name+'.stderr.log'),r.stderr);
      const event={role,model:selected,elapsedMs:Date.now()-started,exitCode:r.code,timedOutOrCapped:r.aborted};
      usage.push(event);
      if(r.aborted || r.code!==0) throw Error('Feniks invocation failed: '+name);
      const parsed=parseEvents(r.stdout);
      event.tokens=parsed.tokens;
      return parsed.value;
    }
  };
}
