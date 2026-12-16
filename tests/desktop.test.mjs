import test from 'node:test';
import assert from 'node:assert/strict';
import {desktopLogin,credentials} from '../local/desktop.mjs';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';

const owner='12345678-1234-1234-1234-123456789012';
const key='wrk-synthetic';
test('desktop reads credentials only through a private pipe',()=>{
 const pair=desktopLogin(false,(exe,args,options)=>{
  assert.match(exe,/powershell\.exe$/i);
  assert.ok(!args.join(' ').includes(key)&&!args.join(' ').includes(owner));
  assert.equal(options.env.YOIN_DESKTOP_ACTION,'start');
  assert.equal(options.windowsHide,false);
  assert.equal(options.timeout,180000);
  assert.deepEqual(options.stdio,['ignore','pipe','pipe']);
  return {status:0,stdout:owner+'\n'+key};
 });
 assert.deepEqual(pair,{owner,key});
});
test('cancel, forget and failure do not start the server or print secrets',()=>{
 assert.equal(desktopLogin(false,()=>({status:2})),null);
 assert.equal(desktopLogin(true,(_,args,options)=>{
  assert.equal(options.env.YOIN_DESKTOP_ACTION,'forget');
  return {status:0};
 }),null);
 assert.throws(()=>desktopLogin(false,()=>({status:1,stderr:key})),/^Error: Windows credentials unavailable$/);
 assert.throws(()=>desktopLogin(false,()=>({status:0,stdout:key})),/^Error: Invalid credentials$/);
});
// Exercise the native Windows encryption and form construction against a temporary
// folder. Neither the user's saved pair nor the real gateway is accessed.
test('Windows DPAPI first use and subsequent launch',{skip:process.platform!=='win32'},()=>{
 const dir=mkdtempSync(join(tmpdir(),'yoin-test-'));
 try{
  const script=credentials.replace("[Environment]::GetFolderPath('LocalApplicationData')",'$env:YOIN_TEST_DIR')
    .replace("if ($form.ShowDialog() -ne 'OK') { exit 2 }",
      "$uid.Text='"+owner+"';$key.Text='"+key+"';$remember.Checked=$true;$submit.PerformClick()");
  for(let i=0;i<2;i++){
   const r=spawnSync('powershell.exe',['-NoProfile','-STA','-Command',script],
    {encoding:'utf8',env:{...process.env,YOIN_TEST_DIR:dir,YOIN_DESKTOP_ACTION:'start'}});
   assert.equal(r.status,0);
   assert.equal(r.stdout,owner+'\n'+key);
  }
 }finally{rmSync(dir,{recursive:true,force:true})}
});

import {openRoom,roomURL} from '../local/desktop.mjs';
test('Windows uses a fixed URL and an empty START title, with fallback on error',()=>{
 const calls=[];
 assert.equal(openRoom((exe,args,opts)=>{
  calls.push({exe,args,opts});return {status:0};
 }),true);
 assert.equal(calls.length,1);
 assert.deepEqual(calls[0].args,['/d','/c','start','""',roomURL]);
 assert.equal(calls[0].opts.windowsVerbatimArguments,true);
 assert.equal(calls[0].opts.windowsHide,false);
 assert.equal(openRoom(exe=>({status:exe.endsWith('powershell.exe')?0:1})),true);
 assert.equal(openRoom(()=>({status:null})),false);
});
