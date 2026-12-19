// bun eval/copilot_budget.ts — first-turn sensitivity only; no agent, judge, or tools.
import { readFileSync, mkdirSync } from 'node:fs';
import { openJournal, terminal } from './budget_journal';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

const root = join(import.meta.dir, '..');
const models = ['claude-opus-5.5','claude-sonnet-5.5','gpt-6.3-astra'];
const caps = [2200,8192,32768];
const provider = 'github-copilot';
const concurrency = Number(process.env.IB_WORKERS ?? 16);
if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 16) throw Error('IB_WORKERS must be 1–16');
const output = join(root,'results/copilot_budget.jsonl');
const pkg = process.env.PI_CODING_AGENT_PATH || join(homedir(),'.bun/install/global/node_modules/@earendil-works/pi-coding-agent/dist/index.js');
type Reply = { stopReason: string; errorMessage?: string; content: Part[]; usage?: { reasoning?: number; output?: number }; responseId?: string };
type Target = { maxTokens: number; provider: string; api: string };
type Runtime = {
  getModel(provider: string, model: string): Target | undefined;
  streamSimple(target: Target, input: {messages: {role: 'user'; content: string; timestamp: number}[]}, options: {maxTokens: number; signal: AbortSignal}): {result(): Promise<Reply>};
};
let rt: Runtime;
let draining = false;
function drain() {
  draining = true;
  console.log('Finishing in-flight trials before stopping. Re-run the same command to resume.');
}
process.on('SIGINT', drain);
process.on('SIGTERM', drain);
type Scenario = {id:string; prompt:string; archetype:string};
type Job = {model:string; cap:number; s:Scenario};
type Part = {type:string; text?:string; thinking?:string; redacted?:boolean};
type Result = {key:string; model:string; case_id:string; cap:number; started:string; elapsedMs:number; finish:string; text:string; reasoning:number|null; output:number|null; receipt:string|null; prompt:string; provider:string; api:string; usage:unknown; blocks:Part[]};
const scenarios:Scenario[] = JSON.parse(readFileSync(join(root,'IntentBench/data/scenarios_145.json'),'utf8'));
const sample = scenarios.filter(s=>s.archetype==='Advanced Research' && !s.id.includes('petase'));
if(sample.length!==18 || new Set(sample.map(s=>s.id)).size!==18) throw Error('Unexpected research cohort');
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
const key=({model,cap,s}:Job)=>`${provider}/${model}:${cap}:${s.id}:${digest(s.prompt)}`;
mkdirSync(join(root,'results'),{recursive:true});
const journal = openJournal(output);
const latest = journal.latest;
const pending = (j:Job) => !terminal(latest.get(key(j)));
const errors = new Map<string,number>();
async function evaluate(j:Job):Promise<void>{
  const {model,cap,s}=j;
  if(draining || !pending(j) || (errors.get(model)??0)>=2) return;
  const target=rt.getModel(provider,model);
  if(!target || target.maxTokens<cap || target.provider!==provider) throw Error('Unsupported target '+model);
  const start=Date.now();
  let blocks:Part[]=[];
  let usage:unknown=null;
  let finish='failed',text='',reasoning:number|null=null,outputTokens:number|null=null,receipt:string|null=null;
  try {
    const msg=await rt.streamSimple(target,{messages:[{role:'user',content:s.prompt,timestamp:start}]},{maxTokens:cap,signal:AbortSignal.timeout(1200000)}).result();
    finish=msg.stopReason;
    if(finish==='error'){
      const message=String(msg.errorMessage||'');
      finish=/refusal|content_filter/i.test(message)?'provider_refusal':/429|rate limit/i.test(message)?'rate_limit':'error';
    }
    // Preserve visible and provider-surfaced blocks in order, not opaque signatures or headers.
    blocks=msg.content.map(({type,text,thinking,redacted}:Part)=>({type,text,thinking,redacted}));
    usage=msg.usage??null;
    text=blocks.filter(c=>c.type==='text').map(c=>c.text).join('').trim();
    reasoning=msg.usage?.reasoning??null;
    outputTokens=msg.usage?.output??null;
    receipt=msg.responseId??null;
  }catch{finish='failed';}
  const record:Result={key:key(j),model,case_id:s.id,cap,started:new Date(start).toISOString(),elapsedMs:Date.now()-start,finish,text,reasoning,output:outputTokens,receipt,prompt:s.prompt,provider,api:target.api,usage,blocks};
  journal.save(record);
  const ok=terminal(record);
  errors.set(model,ok?0:(errors.get(model)??0)+1);
  console.log(latest.size,model,s.id,cap,finish,text.length,reasoning,outputTokens);
}
async function run(jobs:Job[]):Promise<void>{
  const remaining=jobs.filter(pending);
  if(!remaining.length || draining) return;
  if(!rt) {
    const {ModelRuntime}=await import(pathToFileURL(pkg).href);
    rt=await ModelRuntime.create();
  }
  const it=remaining.values();
  console.log('Copilot workers:', concurrency, 'remaining jobs:',remaining.length);
  await Promise.all(Array.from({length:concurrency},async()=>{for(const j of it) await evaluate(j);}));
}
const grid=sample.flatMap(s=>models.flatMap(model=>caps.map(cap=>({s,model,cap}))));
// Fixed shuffled order to avoid confounding an entire cap with a time window.
grid.sort((a,b)=>digest(key(a)).localeCompare(digest(key(b))));
try {
  await run(grid);
  const follow=grid.filter(j=>j.cap===32768 && latest.get(key(j))?.finish==='length').map(j=>({...j,cap:65536}));
  await run(follow);
  const planned=[...grid,...follow];
  const left=planned.filter(pending).length;
  console.log('Completed',planned.length-left,'of',planned.length,'planned, including',follow.length,'conditional high-cap trials');
  if(left) {
    console.warn(left,'unfinished. Resume: bun eval/copilot_budget.ts');
    process.exitCode=2;
  }
} finally { journal.close(); }
