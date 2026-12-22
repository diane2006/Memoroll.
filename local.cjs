const {createServer}=require("node:http");
const {randomUUID,randomBytes}=require("node:crypto");
const {readFile}=require("node:fs/promises");
const {join}=require("node:path");
const {makeHandler,pageSize}=require("./lib/album.cjs");
function demo(){
 const invite=randomBytes(24).toString("hex"),admin=randomBytes(24).toString("hex");
 function memStore(){
 const rows=[];
 const meta=({photo,...entry})=>entry;
 return {
   list:page=>rows.slice(page*pageSize,(page+1)*pageSize+1).map(meta),
   photo:id=>rows.find(row=>row.id===id),
   add:post=>{const row={...post,id:randomUUID(),created_at:new Date().toISOString()};rows.unshift(row);return meta(row);},
   remove:id=>{const i=rows.findIndex(r=>r.id===id);if(i>=0)rows.splice(i,1);}
 };
 }
 const handler=makeHandler({store:memStore(),invite,admin});
 const publicHandler=makeHandler({store:memStore(),admin,publicAlbum:true});
 const assets={"/":["index.html","text/html"],"/privado.html":["privado.html","text/html"],"/admin.html":["admin.html","text/html"],"/style.css":["style.css","text/css"],"/app.js":["app.js","text/javascript"],"/photo-box.js":["photo-box.js","text/javascript"],"/photo-box.css":["photo-box.css","text/css"]};
 const server=createServer(async(req,res)=>{
   const url=new URL(req.url,"http://localhost");
   if(url.pathname==="/api/album") return handler(req,res);
   if(url.pathname==="/api/compartido") return publicHandler(req,res);
   const a=assets[url.pathname];
   if(!a || req.method!=="GET"){res.statusCode=404;return res.end();}
   res.setHeader("Content-Type",a[1]+";charset=utf-8");
   res.setHeader("Referrer-Policy","no-referrer");
   try{res.end(await readFile(join(__dirname,"public",a[0])));}catch{res.statusCode=500;res.end();}
 });
 return {server,invite,admin};
}
if(require.main===module){
 const {server,invite,admin}=demo();
 server.listen(Number(process.env.PORT)||4174,"127.0.0.1",()=>{
  const url="http://127.0.0.1:"+server.address().port+"/";
  console.log("Memoroll local (los recuerdos se borran al cerrar): "+url);
  console.log("Álbum privado de prueba: "+url+"#invite="+invite);
  console.log("Clave de administración local: "+admin);
 });
}
module.exports={demo};
