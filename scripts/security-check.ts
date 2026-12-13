import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {safePath, applyProposal, revertTransaction, sha256} from '../src/engine/transaction.js';
const root=await fs.mkdtemp(path.join(os.tmpdir(),'ivdni-security-'));
const outside=await fs.mkdtemp(path.join(os.tmpdir(),'ivdni-outside-'));
try {
 assert.throws(()=>safePath(root,'../escape'));
 await fs.symlink(outside,path.join(root,'linked'),'dir');
 assert.throws(()=>safePath(root,'linked/file'));
 await fs.writeFile(path.join(root,'a.txt'),'abc');
 const proposal={id:'check',kind:'text' as const,summary:'check',scope:'instance' as const,file:'a.txt',start:0,end:1,oldText:'a',newText:'z',diff:'',preimageHash:sha256('abc'),affectedInstances:1};
 assert.equal((await applyProposal(root,{...proposal,preimageHash:'stale'})).ok,false);
 const applied=await applyProposal(root,proposal);assert.equal(applied.ok,true);
 await fs.writeFile(path.join(root,'a.txt'),'concurrent');
 assert.equal((await revertTransaction(root,applied.transaction!)).ok,false);
 assert.equal(await fs.readFile(path.join(root,'a.txt'),'utf8'),'concurrent');
 console.log('SECURITY_CHECK_OK');
} finally {await fs.rm(root,{recursive:true,force:true});await fs.rm(outside,{recursive:true,force:true});}
