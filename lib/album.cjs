const { timingSafeEqual } = require("node:crypto");
const cols = "id,created_at,title,memory_date,description,author";
const pageSize = 12;
const idRE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function matches(value,secret) {
  if (typeof value !== "string" || !secret) return false;
  const a = Buffer.from(value), b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a,b);
}
function fail(status,message) { return Object.assign(new Error(message),{status}); }
function safePost(body) {
  if(typeof body !== "object" || !body || Array.isArray(body)) throw fail(400,"Faltan datos del recuerdo.");
  const field = (key,max) => typeof body[key] === "string" && body[key].trim().length <= max ? body[key].trim() : null;
  const title=field("title",70), description=field("description",600), author=field("author",40);
  const memory_date=field("memory_date",10), photo=field("photo",1200000);
  if(!title || !description || author===null || !/^\d{4}-\d{2}-\d{2}$/.test(memory_date || "") || Number(memory_date.slice(0,4))<1) throw fail(400,"Completa el título, fecha y descripción.");
  const d=new Date(memory_date+"T12:00:00Z");
  if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==memory_date) throw fail(400,"La fecha no es válida.");
  if(!photo || photo.length%4!==0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(photo)) throw fail(400,"Adjunta una foto JPG válida.");
  const bytes=Buffer.from(photo,"base64");
  if(bytes.length<12 || bytes[0]!==255 || bytes[1]!==216 || bytes[2]!==255 || bytes.at(-2)!==255 || bytes.at(-1)!==217 || bytes.toString("base64")!==photo) throw fail(400,"La foto no es un JPG válido.");
  return {title,description,author:author||"Anónimo",memory_date,photo};
}
async function readBody(req) {
  if(!/^application\/json(?:;.*)?$/i.test(req.headers["content-type"]||"")) throw fail(415,"Se requiere una solicitud JSON.");
  if(typeof req.body==="object" && req.body!==null) return req.body;
  let raw=typeof req.body==="string"?req.body:"";
  if(!raw) for await (const piece of req) { raw+=piece; if(raw.length>1210000) throw fail(413,"La foto es demasiado grande."); }
  if(raw.length>1210000) throw fail(413,"La foto es demasiado grande.");
  try{return JSON.parse(raw);}catch{throw fail(400,"No se pudo leer la publicación.");}
}
function dbFromEnv(env) {
  const {SUPABASE_URL:url,SUPABASE_SECRET_KEY:key}=env;
  if(!url || !key || !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url)) return null;
  const endpoint=url.replace(/\/$/,"")+"/rest/v1/memoroll";
  async function run(filters,method="GET",value) {
    const headers={apikey:key};
    if(key.startsWith("eyJ"))headers.Authorization="Bearer "+key;
    if(value){headers["Content-Type"]="application/json";headers.Prefer="return=representation";}
    const r=await fetch(endpoint+"?"+new URLSearchParams(filters),{method,headers,body:value?JSON.stringify(value):undefined,signal:AbortSignal.timeout(12000)});
    if(!r.ok) throw new Error("Database request failed");
    return r.status===204?null:r.json();
  }
  return {
    list:page=>run({select:cols,order:"created_at.desc,id.desc",limit:pageSize+1,offset:page*pageSize}),
    photo:async id=>(await run({select:"photo",id:"eq."+id,limit:1}))[0]?.photo,
    add:async post=>(await run({select:cols},"POST",post))[0],
    remove:id=>run({id:"eq."+id},"DELETE")
  };
}
function makeHandler({store,invite,admin}) {
  return async(req,res)=>{
    res.setHeader("Cache-Control","private, no-store");
    res.setHeader("X-Content-Type-Options","nosniff");
    res.setHeader("Referrer-Policy","no-referrer");
    function json(status,obj){res.statusCode=status;res.setHeader("Content-Type","application/json; charset=utf-8");res.end(JSON.stringify(obj));}
    try{
      if(!store || !invite || !admin || invite.length<32 || admin.length<32 || invite===admin) return json(503,{error:"El álbum aún no está configurado."});
      const owner=matches(req.headers["x-memoroll-admin"],admin);
      if(!matches(req.headers["x-memoroll-invite"],invite) && !owner)return json(401,{error:"Abre el enlace de invitación para entrar."});
      const q=new URL(req.url,"http://localhost").searchParams, id=q.get("id");
      if(id && !idRE.test(id))return json(400,{error:"Recuerdo inválido."});
      if(req.method==="GET" && id){
        const photo=await store.photo(id);
        if(!photo)return json(404,{error:"Ese recuerdo ya no está disponible."});
        res.setHeader("Content-Type","image/jpeg");return res.end(Buffer.from(photo,"base64"));
      }
      if(req.method==="GET"){
        const raw=q.get("page")??"0"; if(!/^\d{1,6}$/.test(raw))return json(400,{error:"Página inválida."});
        const all=await store.list(Number(raw));
        return json(200,{items:all.slice(0,pageSize),more:all.length>pageSize,owner});
      }
      if(req.method==="POST")return json(201,{item:await store.add(safePost(await readBody(req)))});
      if(req.method==="DELETE" && id){
        if(!owner)return json(403,{error:"Solo quien administra el álbum puede eliminar recuerdos."});
        await store.remove(id);return json(200,{removed:true});
      }
      res.setHeader("Allow","GET, POST, DELETE");return json(405,{error:"Acción no disponible."});
    }catch(e){return json(e.status||502,{error:e.status?e.message:"No se pudo acceder al álbum. Intenta de nuevo."});}
  };
}
module.exports={dbFromEnv,makeHandler,safePost,pageSize};
