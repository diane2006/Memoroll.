const test=require("node:test"), assert=require("node:assert/strict");
const {readFileSync}=require("node:fs");
const {demo}=require("./local.cjs");
test("acceso, aportes entre sesiones, carga de foto y moderación",async()=>{
 const {server,invite,admin}=demo();
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const base="http://127.0.0.1:"+server.address().port+"/api/album";
 const guest={"x-memoroll-invite":invite};
 const post={photo:readFileSync(__dirname+"/test-photo.jpg").toString("base64"), title:"Una tarde",memory_date:"2026-02-02",description:"Foto de prueba.",author:""};
 try{
  assert.equal((await fetch(base)).status,401);
  const add=await fetch(base,{method:"POST",headers:{...guest,"content-type":"application/json"},body:JSON.stringify(post)});
  assert.equal(add.status,201);
  const {item}=await add.json();
  assert.equal(item.author,"Anónimo");
  const feed=await (await fetch(base,{headers:guest})).json();
  assert.equal(feed.items[0].id,item.id); assert.equal(feed.items[0].photo,undefined);
  const photo=base+"?id="+item.id;
  assert.equal((await fetch(photo)).status,401);
  const jpg=await fetch(photo,{headers:guest});
  assert.equal(jpg.headers.get("content-type"),"image/jpeg");
  assert.equal(Buffer.from(await jpg.arrayBuffer()).toString("base64"),post.photo);
  assert.equal((await fetch(photo,{method:"DELETE",headers:guest})).status,403);
  assert.equal((await fetch(photo,{method:"DELETE",headers:{...guest,"x-memoroll-admin":admin}})).status,200);
  assert.equal((await fetch(photo,{headers:guest})).status,404);
  const invalid=await fetch(base,{method:"POST",headers:{...guest,"content-type":"application/json"},body:JSON.stringify({...post,memory_date:"2026-02-30"})});
  assert.equal(invalid.status,400);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
