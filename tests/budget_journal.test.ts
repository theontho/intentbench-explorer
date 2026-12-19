import { expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openJournal, terminal } from '../eval/budget_journal';

function fixture(fn: (path:string, dir:string)=>void) {
  const dir = mkdtempSync(join(tmpdir(), 'ib-budget-test-'));
  try { fn(join(dir,'trial.jsonl'), dir); }
  finally { rmSync(dir, {recursive: true, force:true}); }
}

test('exclusive writer, saves responses and reopens with only failed cases pending', () => fixture(path => {
  const journal=openJournal(path);
  expect(()=>openJournal(path)).toThrow('Cannot lock');
  for(const finish of ['length','stop','provider_refusal','failed','aborted','rate_limit','error']) {
    const row={key:finish,finish,text:'complete record'};
    journal.save(row);
  }
  journal.close();
  const resumed=openJournal(path);
  expect([...resumed.latest.values()].filter(terminal).map(x=>x.key)).toEqual(['length','stop','provider_refusal']);
  expect(readFileSync(path,'utf8')).toContain('complete record');
  resumed.close();
}));

test('preserve torn tail separately; never discard an earlier line',()=>fixture((path,dir)=>{
  const line=JSON.stringify({key:'trial',finish:'length'});
  writeFileSync(path,line+'\n{"key":"cut');
  const recovered=openJournal(path);
  expect(recovered.latest.size).toBe(1);
  recovered.close();
  expect(readFileSync(path,'utf8')).toBe(line+'\n');
  const saved=readdirSync(dir).find(f=>f.endsWith('.partial'));
  expect(readFileSync(join(dir,saved??''),'utf8')).toBe('{"key":"cut');
  writeFileSync(path,'broken\n'+line+'\n');
  expect(()=>openJournal(path)).toThrow();
  expect(readFileSync(path,'utf8')).toBe('broken\n'+line+'\n');
}));

test('complete final line without newline is retained',()=>fixture(path=>{
  const line=JSON.stringify({key:'trial',finish:'stop'});
  writeFileSync(path,line);
  const journal=openJournal(path);
  journal.save({key:'second',finish:'length'});
  journal.close();
  const resumed=openJournal(path);
  expect(resumed.latest.size).toBe(2);
  resumed.close();
}));
