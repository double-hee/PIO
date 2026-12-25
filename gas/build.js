// Code.gs → gas/code.enc + gas/code.ver (열쇠: key.hex, 이 폴더에만 보관)
const fs=require('fs'), crypto=require('crypto');
const [,, codePath, outDir, keyPath]=process.argv;
const keyHex=fs.readFileSync(keyPath,'utf8').trim(), key=Buffer.from(keyHex,'hex');
const src=fs.readFileSync(codePath,'utf8');
const wrapped='(function(){\n'+src+'\n;return function(name){ var f=eval(name); if(typeof f!=="function") throw new Error("서버 코드에 "+name+" 함수가 없어요"); return f; };\n})()';
const nonce=crypto.randomBytes(16), encKey=crypto.createHmac('sha256',key).update('enc').digest(), macKey=crypto.createHmac('sha256',key).update('mac').digest();
const pt=Buffer.from(wrapped,'utf8'), c=Buffer.alloc(pt.length);
for(let i=0;i<pt.length;i+=64){ const ctr=Buffer.alloc(4); ctr.writeUInt32BE(i/64); const blk=crypto.createHmac('sha512',encKey).update(Buffer.concat([nonce,ctr])).digest(); for(let j=0;j<64&&i+j<pt.length;j++) c[i+j]=pt[i+j]^blk[j]; }
const tag=crypto.createHmac('sha256',macKey).update(Buffer.concat([nonce,c])).digest();
fs.mkdirSync(outDir,{recursive:true});
fs.writeFileSync(outDir+'/code.enc', JSON.stringify({v:1,n:nonce.toString('base64'),c:c.toString('base64'),t:tag.toString('base64')}));
const ver=crypto.createHash('sha256').update(tag).digest('hex').slice(0,24);
fs.writeFileSync(outDir+'/code.ver', ver+'\n');
console.log('ver',ver,'bytes',pt.length);
