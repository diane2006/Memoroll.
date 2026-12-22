"use strict";
const $=id=>document.getElementById(id);
const isAdminPage=document.documentElement.dataset.admin==="true";
const publicHome=document.documentElement.dataset.public==="true";
const demo=document.documentElement.dataset.demo==="true";
let admin="", page=0, owner=false, busy=false;
const assets=new Set();
if(new URLSearchParams(location.hash.slice(1)).has("invite")){
 history.replaceState(null,"",location.pathname+location.search+"#recuerdos");
}
function element(tag,label,cls){const el=document.createElement(tag);if(label!=null)el.textContent=label;if(cls)el.className=cls;return el;}
const dateLabel=iso=>new Intl.DateTimeFormat("es-PA",{dateStyle:"long",timeZone:"UTC"}).format(new Date(iso+"T12:00:00Z"));
let demoRows=[];
if(demo){try{demoRows=JSON.parse(localStorage.getItem("memoroll-preview")||"[]");}catch{}}
async function request(params="",method="GET",body,photo=false,raw=false){
 if(demo){
   const q=new URLSearchParams(params), id=q.get("id"), p=Number(q.get("page")||0);
   if(photo){const row=demoRows.find(x=>x.id===id);if(!row)throw Error("Foto no disponible.");return new Blob([Uint8Array.from(atob(row.photo),c=>c.charCodeAt(0))],{type:"image/jpeg"});}
   if(method==="POST"||method==="DELETE"){
     const next=method==="POST"?[{...body,author:body.author.trim()||"Anónimo",id:String(Date.now())+Math.random()},...demoRows]:demoRows.filter(x=>x.id!==id);
     try{localStorage.setItem("memoroll-preview",JSON.stringify(next));}catch{throw Error("No pude guardar la foto en este navegador.");}
     demoRows=next;return {};
   }
   return {items:demoRows.slice(p*12,p*12+12),more:demoRows.length>(p+1)*12,owner:admin==="demo"};
 }
 const headers=admin?{"x-memoroll-admin":admin}:{};
 if(body)headers["Content-Type"]="application/json";
 const endpoint="/api/compartido";
 const response=await fetch(endpoint+(params?"?"+params:""),{method,headers,body:body?JSON.stringify(body):undefined,cache:"no-store"});
 if(!response.ok){let message="No se pudo acceder al álbum.";try{message=(await response.json()).error||message;}catch{}throw Object.assign(Error(message),{httpStatus:response.status});}
 return raw?response:photo?response.blob():response.json();
}
const photos=new WeakMap();
const observer="IntersectionObserver" in window?new IntersectionObserver(entries=>{
 for(const entry of entries)if(entry.isIntersecting){observer.unobserve(entry.target);photos.get(entry.target)?.();}
},{rootMargin:"160px"}):null;
// La foto gira al pasar el ratón; en táctil o con teclado se activa directamente.
function poster(card,image,details,item){
 card.classList.add("flip-poster");
 const scene=element("div",null,"flip-scene"), faces=element("div",null,"flip-faces"), front=element("div",null,"flip-front");
 scene.tabIndex=0;
 scene.setAttribute("role","button");
 scene.setAttribute("aria-controls","detalles-"+item.id);
 details.id="detalles-"+item.id;
 details.classList.add("flip-back");
 front.append(image,element("h3",item.title,"flip-title"));
 faces.append(front,details);
 scene.append(faces);
 card.append(scene);
 let back=false,pointer="mouse";
 const show=next=>{
   back=next;
   card.classList.toggle("is-flipped",next);
   front.setAttribute("aria-hidden",String(next));
   details.setAttribute("aria-hidden",String(!next));
   scene.setAttribute("aria-expanded",String(next));
   scene.setAttribute("aria-label",(next?"Ver foto: ":"Ver detalles: ")+item.title);
   if(next)scene.setAttribute("aria-describedby",details.id);
   else scene.removeAttribute("aria-describedby");
 };
 show(false);
 scene.addEventListener("pointerenter",e=>{if(e.pointerType==="mouse")show(true);});
 scene.addEventListener("pointerleave",e=>{if(e.pointerType==="mouse")show(false);});
 scene.addEventListener("pointerdown",e=>{pointer=e.pointerType;});
 scene.addEventListener("click",e=>{if(pointer!=="mouse"||e.detail===0)show(!back);});
 scene.addEventListener("keydown",e=>{
   if(e.key==="Enter"||e.key===" "){e.preventDefault();show(!back);}
   if(e.key==="Escape")show(false);
 });
}
// Native inline preview using byte ranges rather than waiting for a full Blob.
const previewControls=new WeakMap();
let autoPreview=null;
const previewObserver="IntersectionObserver" in window?new IntersectionObserver(entries=>{
 for(const entry of entries){
   const c=previewControls.get(entry.target);
   if(c)c.visible(entry.isIntersecting);
 }
},{threshold:.4}):null;
function inlinePreview(item,card){
 const figure=element("div",null,"video-preview");
 const video=element("video");
 const label=element("span","Vista previa","video-preview-label");
 const status=element("p","","video-preview-status");
 status.setAttribute("role","status");status.hidden=true;
 video.controls=true;video.playsInline=true;video.muted=true;video.defaultMuted=true;video.preload="none";
 video.setAttribute("aria-label","Vista previa: "+item.title);
 figure.append(video,label,status);
 let sourceSet=false, didTry=false, inView=false, detached=false, wait=null;
 const note=msg=>{status.textContent=msg;status.hidden=!msg;};
 const timed=msg=>{clearTimeout(wait);wait=setTimeout(()=>{if(card.isConnected&&inView)note(msg);},12000);};
 const dispose=()=>{detached=true;clearTimeout(wait);video.pause();video.removeAttribute("src");video.load();};
 const setSource=()=>{
   if(sourceSet)return;
   sourceSet=true;
   video.preload="metadata";
   video.src="/api/compartido?preview=1&id="+encodeURIComponent(item.id);
 };
 const retry=async(onlyDownload,button)=>{
   button.disabled=true;
   note(onlyDownload?"Preparando la descarga…":"Cargando una copia del video…");
   try{
     const blob=await loadVideo(item.id,card);
     if(!card.isConnected||detached)return;
     const url=URL.createObjectURL(blob);assets.add(url);
     const link=element("a","Descargar MP4","secondary video-preview-download");
     link.href=url;link.download="memoroll-"+item.id+".mp4";
     if(onlyDownload){
       button.replaceWith(link); link.focus();note("Descarga lista.");
     }else{
       button.remove();
       figure.append(link);
       video.onerror=()=>note("Tu navegador no reproduce este formato. Puedes descargar el MP4.");
       video.src=url;
       video.play().catch(()=>{});
     }
   }catch{if(card.isConnected){button.disabled=false;note("No pude cargar el video. Intenta otra vez.");}}
 };
 video.onerror=()=>{
   clearTimeout(wait);
   if(detached||!card.isConnected||figure.querySelector(".video-preview-retry"))return;
   note("No se pudo abrir la vista previa.");
   const button=element("button","Cargar en la tarjeta","secondary video-preview-retry");
   button.type="button";
   button.onclick=()=>retry(false,button);
   figure.append(button);
   const download=element("button","Preparar descarga","secondary video-preview-retry");
   download.type="button";download.onclick=()=>retry(true,download);
   figure.append(download);
 };
 video.addEventListener("loadeddata",()=>{clearTimeout(wait);note("");});
 video.addEventListener("playing",()=>{clearTimeout(wait);note("");});
 video.addEventListener("waiting",()=>{if(inView)timed("La conexión está tardando en cargar el video.");});
 video.addEventListener("pointerdown",setSource,{once:true});
 video.addEventListener("focus",setSource,{once:true});
 const visible=onscreen=>{
   inView=onscreen;
   if(!card.isConnected){dispose();return;}
   if(!onscreen){
     if(autoPreview===video){video.pause();autoPreview=null;}
     clearTimeout(wait);
     return;
   }
   setSource();
   const lowData=navigator.connection?.saveData||/^(slow-)?2g$/.test(navigator.connection?.effectiveType||"");
   if(didTry||!publicHome||lowData||matchMedia("(prefers-reduced-motion: reduce)").matches)return;
   didTry=true;
   if(autoPreview&&autoPreview!==video)autoPreview.pause();
   autoPreview=video;
   timed("La conexión está tardando en cargar el video.");
   video.play().catch(()=>{if(autoPreview===video)autoPreview=null;});
 };
 previewControls.set(figure,{visible,dispose});
 return {figure,watch:()=>{if(previewObserver)previewObserver.observe(figure);else setSource();}};
}
function display(item){
 const card=element("article",null,"entry");
 const isVideo=item.kind==="video";
 const image=element("img");image.alt="Foto del recuerdo: "+item.title;
 const preview=isVideo&&!demo?inlinePreview(item,card):null;
 const media=preview?.figure||(isVideo?element("button","Cargar video","media-placeholder"):image);
 if(isVideo&&!preview)media.type="button";
 const text=element("div",null,"copy");
 text.append(element("div",dateLabel(item.memory_date)+" · "+item.author,"stamp"),element("h3",item.title),element("p",item.description));
 if(isVideo)text.prepend(element("span","Video","feed-badge"));
 if(owner){
   const del=element("button","Quitar publicación","secondary");del.type="button";
   del.onclick=async()=>{if(!confirm("¿Quitar este recuerdo y su archivo del álbum?"))return;del.disabled=true;try{await request("id="+encodeURIComponent(item.id),"DELETE");await load();}catch(e){$("feedStatus").textContent=e.message;del.disabled=false;}};
   text.append(del);
 }
 if(publicHome&&!isVideo&&$("feed").classList.contains("poster-feed"))poster(card,image,text,item);
 else card.append(media,text);
 ((isVideo&&$("videoFeed"))||$("feed")).append(card);
 if(preview){preview.watch();return;}
 async function showMedia(){
   try{
     const blob=isVideo&&!demo?await loadVideo(item.id,card):await request("id="+encodeURIComponent(item.id),"GET",undefined,true);
     if(!card.isConnected)return;
     const url=URL.createObjectURL(blob);assets.add(url);
     if(isVideo){
       const player=element("video");player.controls=true;player.playsInline=true;player.preload="metadata";
       player.setAttribute("aria-label","Video del recuerdo: "+item.title);
       player.onerror=()=>{
         if(!player.isConnected)return;
         const fallback=element("div",null,"video-download-fallback");
         fallback.append(element("p","Este navegador no reproduce el video. Puedes descargar el MP4 y abrirlo con tu reproductor."));
         const download=element("a","Descargar MP4","secondary");
         download.href=url;download.download="memoroll-"+item.id+".mp4";
         fallback.append(download);
         player.replaceWith(fallback);
         download.focus();
       };
       player.src=url;media.replaceWith(player);player.focus();
     }else image.src=url;
   }catch{
     if(isVideo){media.disabled=false;media.textContent="Volver a cargar el video";}
     else image.alt="Foto no disponible: "+item.title;
   }
 }
 if(isVideo)media.onclick=()=>{media.disabled=true;media.textContent="Cargando video…";showMedia();};
 else if("IntersectionObserver" in window)observer.observe(image),photos.set(image,showMedia);
 else showMedia();
}
async function load(append=false){
 if(busy)return;
 busy=true;$("more").disabled=true;
 try{
   const next=append?page+1:0;
   const result=await request("page="+next);
   if(isAdminPage&&!result.owner)throw Error("Ingresa tu clave de administración.");
   page=next;owner=(isAdminPage||demo)&&result.owner;
   const firstOpen=$("inside").hidden;
   $("locked").hidden=true;$("inside").hidden=false;
   if($("heroNew"))$("heroNew").hidden=false;if($("goNew"))$("goNew").hidden=false;
   if(!append){observer?.disconnect();previewObserver?.disconnect();for(const node of $("inside").querySelectorAll(".video-preview"))previewControls.get(node)?.dispose();autoPreview=null;for(const url of assets)URL.revokeObjectURL(url);assets.clear();$("feed").replaceChildren();$("videoFeed")?.replaceChildren();}
   if(!append && document.getElementById("photo-box-root")) {
     const prints=result.items.filter(item=>item.kind!=="video").slice(0,3).map(item=>({
       id:item.id,title:item.title,caption:item.description,alt:"Foto del recuerdo: "+item.title,
       src:"/api/compartido?id="+encodeURIComponent(item.id)
     }));
     window.dispatchEvent(new CustomEvent("memoroll:prints",{detail:prints}));
   }
   result.items.forEach(display);
   $("more").hidden=!result.more;
   if($("videoFeed")){
     $("feedStatus").textContent="";
     for(const [feedId,emptyId,media] of [["feed","photoEmpty","fotos"],["videoFeed","videoEmpty","videos"]]){
       const empty=$(emptyId);
       empty.hidden=$(feedId).children.length>0;
       empty.textContent=result.more?`Todavía no hay ${media} entre los recuerdos cargados.`:`Todavía no se han publicado ${media}.`;
     }
   }else $("feedStatus").textContent=$("feed").children.length?"":"Todavía no hay recuerdos. Comparte el primero.";
   if(firstOpen&&publicHome&&["#recuerdos","#fotos","#videos","#nuevo"].includes(location.hash)){
     const target=location.hash;
     requestAnimationFrame(()=>{if(location.hash===target)$(target.slice(1))?.scrollIntoView();});
   }
 }catch(e){if($("inside").hidden)$("lockMessage").textContent=e.message;else $("feedStatus").textContent=e.message;}
 finally{busy=false;$("more").disabled=false;}
}
function loadPhotoImage(url){
 return new Promise((resolve,reject)=>{
   const image=new Image();
   image.onload=()=>resolve(image);
   image.onerror=()=>reject(new Error("Imagen no disponible."));
   image.src=url;
 });
}
function photoDataUrl(file){
 return new Promise((resolve,reject)=>{
   const reader=new FileReader();
   reader.onload=()=>resolve(reader.result);
   reader.onerror=()=>reject(reader.error);
   reader.onabort=()=>reject(new Error("Lectura cancelada."));
   reader.readAsDataURL(file);
 });
}
function fileBytes(file){
 return new Promise((resolve,reject)=>{
   const reader=new FileReader();
   const done=(value,error)=>{clearTimeout(timer);reader.onload=reader.onerror=reader.onabort=null;error?reject(error):resolve(value);};
   const timer=setTimeout(()=>{reader.abort();done(null,Error("La galería tardó demasiado en entregar el archivo."));},9000);
   reader.onload=()=>done(reader.result);
   reader.onerror=reader.onabort=()=>done(null,Error("No pude leer el archivo seleccionado."));
   try{reader.readAsArrayBuffer(file);}catch(e){done(null,e);}
 });
}
function photoType(bytes){
 const ascii=(n,m)=>String.fromCharCode(...bytes.subarray(n,m));
 if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return "image/jpeg";
 if(bytes[0]===137&&ascii(1,4)==="PNG"&&bytes[4]===13&&bytes[5]===10&&bytes[6]===26&&bytes[7]===10)return "image/png";
 if(ascii(0,4)==="RIFF"&&ascii(8,12)==="WEBP")return "image/webp";
 if(ascii(4,8)==="ftyp"){
   const values=[ascii(8,12)];
   const size=bytes.length>=16?new DataView(bytes.buffer).getUint32(0):0;
   for(let i=16;i+4<=Math.min(size,bytes.length,256);i+=4)values.push(ascii(i,i+4));
   if(values.some(x=>x==="avif"||x==="avis"))return "image/avif";
   if(values.some(x=>["heic","heix","hevc","hevx","mif1","msf1"].includes(x)))return "image/heic";
 }
 return "";
}
function jpegOrientation(bytes){
 const v=new DataView(bytes.buffer);let o=2;
 while(o+4<=bytes.length&&bytes[o]===255){
   while(bytes[o]===255)o++;
   const marker=bytes[o++];
   if(marker===218||marker===217||o+2>bytes.length)break;
   const n=v.getUint16(o), end=o+n;
   if(n<2||end>bytes.length)break;
   if(marker===225&&n>=16&&String.fromCharCode(...bytes.subarray(o+2,o+8))==="Exif\0\0"){
     const base=o+8, bo=v.getUint16(base);
     if(bo!==0x4949&&bo!==0x4d4d)break;
     const little=bo===0x4949, ifd=base+v.getUint32(base+4,little);
     if(ifd<base+8||ifd+2>end)break;
     const count=v.getUint16(ifd,little);
     for(let i=0;i<count;i++){
       const e=ifd+2+12*i;if(e+12>end)break;
       if(v.getUint16(e,little)===274&&v.getUint16(e+2,little)===3&&v.getUint32(e+4,little)===1){
         const number=v.getUint16(e+8,little);return number>=1&&number<=8?number:1;
       }
     }
     break;
   }
   o=end;
 }
 return 1;
}
async function nativePhoto(blob){
 let url;
 try{
   url=URL.createObjectURL(blob);
   try{return await loadPhotoImage(url);}catch{}
   try{if(typeof createImageBitmap==="function")return await createImageBitmap(blob);}catch{}
   try{return await loadPhotoImage(await photoDataUrl(blob));}catch{return null;}
 }finally{if(url)URL.revokeObjectURL(url);}
}
async function fallbackJpeg(bytes){
 if(typeof Worker!=="function")return null;
 return new Promise(resolve=>{
   let worker;
   try{worker=new Worker("/jpeg-worker.js");}catch{resolve(null);return;}
   const finish=(value)=>{clearTimeout(timer);worker.terminate();resolve(value);};
   const timer=setTimeout(()=>finish(null),9000);
   worker.onerror=()=>finish(null);
   worker.onmessage=({data})=>finish(data);
   try{worker.postMessage(bytes.buffer,[bytes.buffer]);}catch{finish(null);}
 });
}
async function encodePhoto(file){
 if(!file?.size)throw Error("Elige una foto que esté guardada en tu dispositivo.");
 if(file.size>12*1024*1024)throw Error("Esta foto supera 12 MB. Elige una copia más pequeña.");
 let bytes;
 try{bytes=new Uint8Array(await fileBytes(file));}
 catch{throw Error("Tu galería no entregó la foto. Descárgala al teléfono y selecciónala otra vez. El texto sigue guardado en el formulario.");}
 const type=photoType(bytes);
 if(!type)throw Error("El contenido no es una foto JPG, PNG, WebP o AVIF válida, aunque el nombre termine en .jpg. Guarda una copia desde tu galería y vuelve a seleccionarla.");
 // Use actual file bytes instead of trusting the name or the gallery's MIME type.
 const blob=new Blob([bytes],{type});
 let image=await nativePhoto(blob), orient=1;
 try{
   if(!image&&type==="image/jpeg"){
     orient=jpegOrientation(bytes);
     const result=await fallbackJpeg(bytes);
     if(result){
       image=element("canvas");image.width=result.width;image.height=result.height;
       image.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(result.pixels),result.width,result.height),0,0);
     }
   }
   if(!image?.width||!image?.height)throw Error(type==="image/heic"
     ?"Tu navegador no abre esta foto HEIC. Exporta una copia JPG desde tu galería y selecciónala otra vez."
     :"No se pudo leer esta foto. Intenta guardar otra copia JPG o PNG. No tienes que volver a escribir el recuerdo.");
   const scale=Math.min(1,1280/Math.max(image.width,image.height)), w=Math.max(1,Math.round(image.width*scale)), h=Math.max(1,Math.round(image.height*scale));
   const canvas=element("canvas");canvas.width=orient>=5?h:w;canvas.height=orient>=5?w:h;
   const ctx=canvas.getContext("2d");ctx.fillStyle="white";ctx.fillRect(0,0,canvas.width,canvas.height);
   const tx={2:[-1,0,0,1,w,0],3:[-1,0,0,-1,w,h],4:[1,0,0,-1,0,h],5:[0,1,1,0,0,0],6:[0,1,-1,0,h,0],7:[0,-1,-1,0,h,w],8:[0,-1,1,0,0,w]}[orient];
   if(tx)ctx.setTransform(...tx);
   ctx.drawImage(image,0,0,w,h);
   for(const quality of [.82,.67,.48]){const data=canvas.toDataURL("image/jpeg",quality).split(",")[1];if(data?.length<=1200000)return data;}
   throw Error("La imagen quedó demasiado grande. Prueba con otra foto.");
 }finally{image?.close?.();}
}
const videoInlineLimit=2*1024*1024;
const videoUploadLimit=10*1024*1024;
const videoPartBytes=1536*1024;
async function loadVideo(id,card){
 const params="id="+encodeURIComponent(id)+"&part=";
 const first=await request(params+"0","GET",undefined,false,true);
 const total=Number(first.headers.get("X-Memoroll-Parts")||1);
 if(!Number.isInteger(total)||total<1||total>7)throw Error("No se pudo abrir el video.");
 const parts=[await first.blob()];
 for(let index=1;index<total;index++){
   if(!card.isConnected)throw Error("La publicación cambió.");
   parts.push(await request(params+index,"GET",undefined,true));
 }
 return new Blob(parts,{type:"video/mp4"});
}
async function publishVideo(bytes,record,progress){
 const {uploadId}=await request("upload=start","POST",{...record,size:bytes.byteLength});
 const total=Math.ceil(bytes.byteLength/videoPartBytes);
 for(let part=0;part<total;part++){
   progress.textContent="Subiendo video ("+(part+1)+" de "+total+")…";
   const data=videoBase64(bytes.subarray(part*videoPartBytes,(part+1)*videoPartBytes));
   const body={uploadId,part,data};
   let result;
   try{result=await request("upload=part","POST",body);}
   catch(error){
     if(!(error instanceof TypeError)&&error.httpStatus<500)throw error;
     result=await request("upload=part","POST",body);
   }
   if(part===total-1&&!result.complete)throw Error("No se completó la carga del video.");
 }
}
// Validate the MP4 container without asking the uploader's device to decode it.
const mp4Brand=/^(iso[0-9m]|mp4[12]|avc1|hvc1|hev1|av01|M4V[ HP]|MSNV|dash|cmfc|cmfs|F4V )$/;
function movieBoxes(bytes){
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const ascii=offset=>String.fromCharCode(...bytes.subarray(offset,offset+4));
 let nodes=0;
 function read(start,limit,visit){
   for(let i=start;i<limit;){
     if(i+8>limit||++nodes>12000)return false;
     let length=view.getUint32(i), header=8;
     const type=ascii(i+4);
     if(length===1){
       if(i+16>limit||view.getUint32(i+8)!==0)return false;
       length=view.getUint32(i+12);header=16;
     }else if(length===0)length=limit-i;
     if(length<header||i+length>limit)return false;
     if(visit(type,i+header,i+length)===false)return false;
     i+=length;
   }
   return true;
 }
 let mp4=false,hasVideo=false,hasData=false;
 const parseOK=read(0,bytes.length,(type,from,to)=>{
   if(type==="ftyp"){
     if(to-from<8||to-from>4096||(to-from)%4!==0||from>65536)return false;
     mp4=mp4Brand.test(ascii(from));
     for(let i=from+8;!mp4&&i<to;i+=4)mp4=mp4Brand.test(ascii(i));
   }else if(type==="mdat"&&to>from){
     hasData=true;
   }else if(type==="moov"){
     return read(from,to,(a,b,c)=>a==="trak"?read(b,c,(d,e,f)=>d==="mdia"?read(e,f,(handler,g,h)=>{
       if(handler==="hdlr"&&h-g>=12&&ascii(g+8)==="vide")hasVideo=true;
     }):true):true);
   }
 });
 return parseOK&&mp4&&hasVideo&&hasData;
}
function videoBase64(bytes){
 let data="";
 for(let i=0;i<bytes.length;i+=16384)data+=String.fromCharCode(...bytes.subarray(i,i+16384));
 return btoa(data);
}
// On Android some file providers fail on full-file reads even though small slices work.
async function readVideoFile(file,progress){
 const deadline=Date.now()+42000;
 const attempt=async (read,ms)=>{
   const left=Math.min(ms,deadline-Date.now());
   if(left<=0)throw Error("La lectura tardó demasiado.");
   let timer;
   try{return await Promise.race([Promise.resolve().then(read),new Promise((_,reject)=>{
     timer=setTimeout(()=>reject(Error("La lectura tardó demasiado.")),left);
   })]);}finally{clearTimeout(timer);}
 };
 function good(buffer,size){
   if(!buffer||buffer.byteLength!==size)throw Error("El archivo llegó incompleto.");
   return buffer;
 }
 if(typeof file.arrayBuffer==="function"){
   try{return new Uint8Array(good(await attempt(()=>file.arrayBuffer(),13000),file.size));}
   catch{}
   try{
     const bytes=new Uint8Array(file.size), step=512*1024;
     for(let offset=0;offset<file.size;offset+=step){
       const slice=file.slice(offset,Math.min(file.size,offset+step));
       const buffer=good(await attempt(()=>slice.arrayBuffer(),8000),slice.size);
       bytes.set(new Uint8Array(buffer),offset);
       if(progress)progress.textContent="Leyendo video… "+Math.round(100*(offset+slice.size)/file.size)+" %";
     }
     return bytes;
   }catch{}
 }
 return new Uint8Array(good(await attempt(()=>fileBytes(file),10000),file.size));
}
async function encodeMedia(file,progress){
 const isVideo=publicHome&&(file?.type==="video/mp4"||/\.mp4$/i.test(file?.name||""));
 if(!isVideo)return {photo:await encodePhoto(file),kind:"photo"};
 if(!file?.size||file.size>videoUploadLimit)throw Error("El video debe ser MP4 y pesar hasta 10 MB.");
 let bytes;
 if(progress)progress.textContent="Leyendo video…";
 try{bytes=await readVideoFile(file,progress);}
 catch{throw Error("Chrome no pudo leer este archivo. Usa «Elegir desde Archivos» y selecciona una copia de Descargas. No tienes que volver a escribir nada.");}
 if(bytes.byteLength!==file.size||!movieBoxes(bytes))throw Error("No pude leer una pista de video MP4 válida. Prueba con una copia descargada o exportada de nuevo.");
 if(bytes.byteLength>videoInlineLimit&&!demo)return {largeVideo:bytes};
 return {photo:videoBase64(bytes),kind:"video"};
}
const normalMedia=$("memoryMedia"), fileMedia=$("memoryFiles"), selectedLabel=$("memoryFileSelected");
if(normalMedia&&fileMedia){
 $("openMemoryFiles").onclick=()=>fileMedia.click();
 normalMedia.addEventListener("change",()=>{
   if(!normalMedia.files.length)return;
   fileMedia.value="";
   normalMedia.required=true;
   selectedLabel.hidden=true;
   selectedLabel.textContent="";
   $("formStatus").textContent="";
 });
 fileMedia.addEventListener("change",()=>{
   const file=fileMedia.files[0];
   if(!file)return;
   normalMedia.value="";
   normalMedia.required=false;
   selectedLabel.textContent="Seleccionado desde Archivos: "+file.name;
   selectedLabel.hidden=false;
   $("formStatus").textContent="";
 });
 $("memory").addEventListener("reset",()=>{
   normalMedia.required=true;
   selectedLabel.hidden=true;
   selectedLabel.textContent="";
 });
}
if($("memory"))$("memory").onsubmit=async e=>{
 e.preventDefault();const form=e.currentTarget,button=form.querySelector("button"),values=new FormData(form);
 button.disabled=true;$("formStatus").textContent="Guardando el recuerdo…";
 try{
   const record=Object.fromEntries(["title","description","author","memory_date"].map(k=>[k,values.get(k).trim()]));
   if(!record.title||!record.description)throw Error("Escribe un título y una descripción.");
   const file=fileMedia?.files?.[0]||values.get("photo");
   const media=await encodeMedia(file,$("formStatus"));
   if(media.largeVideo)await publishVideo(media.largeVideo,record,$("formStatus"));
   else await request("","POST",{...record,...media});
   form.reset();$("formStatus").textContent="Recuerdo publicado.";await load();
 }catch(err){$("formStatus").textContent=err.message||"No se pudo publicar.";}
 finally{button.disabled=false;}
};
if((isAdminPage||demo)&&$("admin"))$("admin").onsubmit=async e=>{
 e.preventDefault();const f=e.currentTarget;admin=f.elements.admin.value.trim();
 try{const result=await request("page=0");if(!result.owner)throw Error("Clave incorrecta.");f.reset();$("adminStatus").textContent="Moderación activa en esta pestaña.";await load();}
 catch(err){admin="";owner=false;$("inside").hidden=true;$("locked").hidden=false;$("adminStatus").textContent=err.message;}
};
$("refresh").onclick=()=>load();$("more").onclick=()=>load(true);
if($("demoBanner"))$("demoBanner").hidden=!demo;
if(demo)$("adminStatus").textContent="Clave de moderación de la vista previa: demo";
if(!isAdminPage)load();
