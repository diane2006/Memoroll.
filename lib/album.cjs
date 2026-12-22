const { randomUUID,timingSafeEqual } = require("node:crypto");
const cols = "id,created_at,title,memory_date,description,author";
const pageSize = 12;
const idRE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function matches(value,secret) {
  if (typeof value !== "string" || !secret) return false;
  const a = Buffer.from(value), b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a,b);
}
function fail(status,message) { return Object.assign(new Error(message),{status}); }
const videoInline=2*1024*1024;
const videoMax=10*1024*1024;
const partBytes=1536*1024;
const partText=partBytes/3*4;
const inlineText=Math.ceil(videoInline/3)*4;
function readFields(body) {
  if(typeof body !== "object" || !body || Array.isArray(body)) throw fail(400,"Faltan datos del recuerdo.");
  const field=(key,max)=>typeof body[key]==="string" && body[key].trim().length<=max ? body[key].trim() : null;
  const title=field("title",70),description=field("description",600),author=field("author",40),memory_date=field("memory_date",10);
  if(!title || !description || author===null || !/^\d{4}-\d{2}-\d{2}$/.test(memory_date||"") || Number(memory_date.slice(0,4))<1)
    throw fail(400,"Completa el título, fecha y descripción.");
  const d=new Date(memory_date+"T12:00:00Z");
  if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==memory_date)throw fail(400,"La fecha no es válida.");
  return {title,description,author:author||"Anónimo",memory_date};
}
function mediaBytes(data,max,message) {
  if(typeof data!=="string" || !data.length || data.length>max || data.length%4!==0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data))throw fail(400,message);
  const bytes=Buffer.from(data,"base64");
  if(bytes.toString("base64")!==data)throw fail(400,message);
  return bytes;
}
function mp4Start(bytes) {
  const legal=/^(iso[0-9m]|mp4[12]|avc1|hvc1|hev1|av01|M4V[ HP]|MSNV|dash|cmfc|cmfs|F4V )$/;
  let offset=0;
  while(offset+8<=bytes.length && offset<65536){
    let size=bytes.readUInt32BE(offset),head=8;
    const type=bytes.toString("ascii",offset+4,offset+8);
    if(size===1){
      if(offset+16>bytes.length||bytes.readUInt32BE(offset+8)!==0)return false;
      size=bytes.readUInt32BE(offset+12);head=16;
    }
    if(size<head||size>bytes.length-offset)return false;
    if(type==="ftyp"){
      if(size-head<8||size-head>4096||(size-head)%4!==0)return false;
      const pos=offset+head;
      if(legal.test(bytes.toString("ascii",pos,pos+4)))return true;
      for(let p=pos+8;p+4<=offset+size;p+=4)if(legal.test(bytes.toString("ascii",p,p+4)))return true;
      return false;
    }
    if(!["free","skip","wide","uuid"].includes(type))return false;
    offset+=size;
  }
  return false;
}
function safePost(body, publicAlbum=false) {
  const fields=readFields(body), kind=publicAlbum&&body.kind==="video"?"video":"photo";
  const photo=typeof body.photo==="string"?body.photo.trim():"";
  const bad=kind==="video"?"Adjunta un video MP4 válido. Para videos de más de 2 MB, recarga Memoroll.":"Adjunta una foto JPG válida.";
  const bytes=mediaBytes(photo,kind==="video"?inlineText:1200000,bad);
  if(kind==="video"){
    if(bytes.length>videoInline||!mp4Start(bytes))throw fail(400,bad);
  }else if(bytes.length<12||bytes[0]!==255||bytes[1]!==216||bytes[2]!==255||bytes.at(-2)!==255||bytes.at(-1)!==217)throw fail(400,bad);
  return {...fields,photo,...(publicAlbum?{kind}:{})};
}
async function readBody(req,limit=1210000) {
  if(!/^application\/json(?:;.*)?$/i.test(req.headers["content-type"]||"")) throw fail(415,"Se requiere una solicitud JSON.");
  if(typeof req.body==="object" && req.body!==null) return req.body;
  let raw=typeof req.body==="string"?req.body:"";
  if(!raw) for await (const piece of req) { raw+=piece; if(raw.length>limit) throw fail(413,"El archivo es demasiado grande."); }
  if(raw.length>limit) throw fail(413,"El archivo es demasiado grande.");
  try{return JSON.parse(raw);}catch{throw fail(400,"No se pudo leer la publicación.");}
}
function dbFromEnv(env,publicAlbum=false) {
  const {SUPABASE_URL:url,SUPABASE_SECRET_KEY:key}=env;
  if(!url || !key || !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url)) return null;
  const endpoint=url.replace(/\/$/,"")+"/rest/v1/"+(publicAlbum?"memoroll_shared":"memoroll");
  const select=publicAlbum?cols+",kind":cols;
  async function run(filters,method="GET",value) {
    const headers={apikey:key};
    if(key.startsWith("eyJ"))headers.Authorization="Bearer "+key;
    if(value){headers["Content-Type"]="application/json";headers.Prefer="return=representation";}
    const r=await fetch(endpoint+"?"+new URLSearchParams(filters),{method,headers,body:value?JSON.stringify(value):undefined,signal:AbortSignal.timeout(12000)});
    if(!r.ok){
      if(method==="POST" && publicAlbum){const err=await r.json().catch(()=>null);if(err?.code==="MO429")throw fail(429,"El álbum alcanzó su límite por ahora. Intenta más tarde.");}
      throw new Error("Database request failed");
    }
    return r.status===204?null:r.json();
  }
  async function rpc(name,body) {
    const headers={apikey:key,"Content-Type":"application/json"};
    if(key.startsWith("eyJ"))headers.Authorization="Bearer "+key;
    const r=await fetch(url.replace(/\/$/,"")+"/rest/v1/rpc/"+name,{method:"POST",headers,body:JSON.stringify(body),signal:AbortSignal.timeout(18000)});
    if(!r.ok){
      const err=await r.json().catch(()=>null);
      if(err?.code==="MO429")throw fail(429,"El álbum alcanzó su límite por ahora. Intenta más tarde.");
      if(err?.code==="MO404")throw fail(404,"La carga venció. Vuelve a publicar el video.");
      if(err?.code==="MO400")throw fail(400,"No se pudo validar una parte del video.");
      throw Error("Database request failed");
    }
    return r.status===204?null:r.json();
  }
  return {
    ...(publicAlbum?{
      beginVideo:(id,size,details)=>rpc("memoroll_video_start",{p_id:id,p_size:size,p_details:details}),
      appendVideo:(id,part,data)=>rpc("memoroll_video_append",{p_id:id,p_part:part,p_data:data}),
      mediaPart:(id,part)=>rpc("memoroll_media_part",{p_id:id,p_part:part}),
      videoRange:(id,from,to,suffix)=>rpc("memoroll_video_range",{p_id:id,p_from:from,p_to:to,p_suffix:suffix})
    }:{}),
    list:page=>run({select,order:"created_at.desc,id.desc",limit:pageSize+1,offset:page*pageSize}),
    photo:async id=>(await run({select:publicAlbum?"photo,kind":"photo",id:"eq."+id,limit:1}))[0],
    add:async post=>(await run({select},"POST",post))[0],
    remove:id=>run({id:"eq."+id},"DELETE")
  };
}
function makeHandler({store,invite,admin,publicAlbum=false}) {
  return async(req,res)=>{
    res.setHeader("Cache-Control","private, no-store");
    res.setHeader("X-Content-Type-Options","nosniff");
    res.setHeader("Referrer-Policy","no-referrer");
    function json(status,obj){res.statusCode=status;res.setHeader("Content-Type","application/json; charset=utf-8");res.end(JSON.stringify(obj));}
    try{
      if(!store || !admin || admin.length<32 || (!publicAlbum && (!invite || invite.length<32 || invite===admin))) return json(503,{error:"El álbum aún no está configurado."});
      const owner=matches(req.headers["x-memoroll-admin"],admin);
      if(!publicAlbum && !matches(req.headers["x-memoroll-invite"],invite) && !owner)return json(401,{error:"Abre el enlace de invitación para entrar."});
      const q=new URL(req.url,"http://localhost").searchParams, id=q.get("id");
      if(id && !idRE.test(id))return json(400,{error:"Recuerdo inválido."});
      if(publicAlbum&&id&&q.get("preview")==="1"&&(req.method==="GET"||req.method==="HEAD")){
        if(!store.videoRange)return json(503,{error:"Vista previa no disponible."});
        const header=req.headers.range;
        const m=typeof header==="string"?/^bytes=(\d{1,9})?-(\d{1,9})?$/.exec(header):null;
        const requested=Boolean(m&&(m[1]||m[2]));
        const head=req.method==="HEAD";
        const from=head?null:requested?(m[1]?Number(m[1]):null):0;
        const to=!head&&requested&&m[1]&&m[2]?Number(m[2]):null;
        const suffix=!head&&requested&&!m[1]?Number(m[2]):null;
        const result=await store.videoRange(id,from,to,suffix);
        if(!result)return json(404,{error:"Vista previa no disponible."});
        res.setHeader("Accept-Ranges","bytes");
        res.setHeader("Content-Type","video/mp4");
        if(result.unsatisfiable||(!head&&((header&&!requested)||(!requested&&result.total>1048576)))){
          res.statusCode=416;
          res.setHeader("Content-Range","bytes */"+result.total);
          return res.end();
        }
        if(head){
          res.setHeader("Content-Length",String(result.total));
          return res.end();
        }
        const bytes=Buffer.from(result.data,"base64");
        if(requested){
          res.statusCode=206;
          res.setHeader("Content-Range",`bytes ${result.from}-${result.to}/${result.total}`);
        }
        res.setHeader("Content-Length",String(bytes.length));
        return res.end(bytes);
      }
      if(req.method==="GET" && id){
        const raw=q.get("part");
        if(raw!==null && (!publicAlbum || !/^[0-6]$/.test(raw)))return json(400,{error:"Parte de video inválida."});
        if(publicAlbum&&store.mediaPart){
          const result=await store.mediaPart(id,raw===null?0:Number(raw));
          if(!result?.data)return json(404,{error:"Ese recuerdo ya no está disponible."});
          if(raw===null&&result.total>1)return json(409,{error:"Recarga Memoroll para reproducir este video."});
          res.setHeader("X-Memoroll-Parts",String(result.total));
          res.setHeader("Content-Type",result.kind==="video"?"video/mp4":"image/jpeg");
          return res.end(Buffer.from(result.data,"base64"));
        }
        const result=await store.photo(id);
        const {photo,kind}=typeof result==="string"?{photo:result}:result||{};
        if(!photo || (raw!==null&&Number(raw)!==0))return json(404,{error:"Ese recuerdo ya no está disponible."});
        res.setHeader("X-Memoroll-Parts","1");
        res.setHeader("Content-Type",kind==="video"?"video/mp4":"image/jpeg");return res.end(Buffer.from(photo,"base64"));
      }
      if(req.method==="GET"){
        const raw=q.get("page")??"0"; if(!/^\d{1,6}$/.test(raw))return json(400,{error:"Página inválida."});
        const all=await store.list(Number(raw));
        return json(200,{items:all.slice(0,pageSize),more:all.length>pageSize,owner});
      }
      if(req.method==="POST"){
        if(publicAlbum){
          if(req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"]!=="same-origin")return json(403,{error:"Publica desde Memoroll."});
          if(Number(req.headers["content-length"])>2810000)return json(413,{error:"El archivo es demasiado grande."});
        }
        const upload=q.get("upload");
        if(publicAlbum&&upload!==null){
          if(!["start","part"].includes(upload))return json(400,{error:"Acción de carga inválida."});
          if(!store.beginVideo||!store.appendVideo)return json(503,{error:"La carga de videos grandes no está disponible."});
          const body=await readBody(req,upload==="start"?4000:partText+1024);
          if(upload==="start"){
            const details=readFields(body),size=body.size;
            if(!Number.isInteger(size)||size<=videoInline||size>videoMax)return json(400,{error:"El video debe pesar hasta 10 MB."});
            const uploadId=randomUUID();
            await store.beginVideo(uploadId,size,details);
            return json(201,{uploadId});
          }
          if(!body||typeof body.uploadId!=="string"||!idRE.test(body.uploadId)||!Number.isInteger(body.part)||body.part<0||body.part>6)
            return json(400,{error:"Parte de video inválida."});
          const chunk=mediaBytes(body.data,partText,"No se pudo validar una parte del video.");
          if(chunk.length>partBytes||(body.part===0&&!mp4Start(chunk)))return json(400,{error:"Adjunta un video MP4 válido."});
          const result=await store.appendVideo(body.uploadId,body.part,body.data);
          return json(200,result);
        }
        return json(201,{item:await store.add(safePost(await readBody(req,publicAlbum?2810000:1210000),publicAlbum))});
      }
      if(req.method==="DELETE" && id){
        if(!owner)return json(403,{error:"Solo quien administra el álbum puede eliminar recuerdos."});
        await store.remove(id);return json(200,{removed:true});
      }
      res.setHeader("Allow","GET, POST, DELETE");return json(405,{error:"Acción no disponible."});
    }catch(e){return json(e.status||502,{error:e.status?e.message:"No se pudo acceder al álbum. Intenta de nuevo."});}
  };
}
module.exports={dbFromEnv,makeHandler,safePost,pageSize};
