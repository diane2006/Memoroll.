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
async function request(params="",method="GET",body,photo=false){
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
 if(!response.ok){let message="No se pudo acceder al álbum.";try{message=(await response.json()).error||message;}catch{}throw Error(message);}
 return photo?response.blob():response.json();
}
const photos=new WeakMap();
const observer="IntersectionObserver" in window?new IntersectionObserver(entries=>{
 for(const entry of entries)if(entry.isIntersecting){observer.unobserve(entry.target);photos.get(entry.target)?.();}
},{rootMargin:"160px"}):null;
// Montaje propio para Memoroll: foto al frente y ficha al reverso.
const flipHandlers=new WeakMap();
const reducedFlips=window.matchMedia("(prefers-reduced-motion: reduce)");
const flipObserver="IntersectionObserver" in window?new IntersectionObserver(entries=>{
 for(const entry of entries){
   if(!entry.isIntersecting)continue;
   flipObserver.unobserve(entry.target);
   flipHandlers.get(entry.target)?.();
 }
},{threshold:.5}):null;
function poster(card,image,details,item){
 card.classList.add("flip-poster");
 const scene=element("div",null,"flip-scene");
 const faces=element("div",null,"flip-faces");
 const front=element("div",null,"flip-front");
 details.classList.add("flip-back");
 details.setAttribute("aria-hidden","true");
 front.append(image,element("h3",item.title,"flip-title"));
 faces.append(front,details);
 scene.append(faces);
 const toggle=element("button","Ver detalles","flip-toggle");
 toggle.type="button";
 toggle.setAttribute("aria-pressed","false");
 toggle.setAttribute("aria-label","Ver detalles: "+item.title);
 card.append(scene,toggle);
 let isBack=false,touched=false;
 const show=back=>{
   if(!card.isConnected)return;
   isBack=back;
   card.classList.toggle("is-flipped",back);
   front.setAttribute("aria-hidden",String(back));
   details.setAttribute("aria-hidden",String(!back));
   toggle.setAttribute("aria-pressed",String(back));
   toggle.textContent=back?"Ver foto":"Ver detalles";
   toggle.setAttribute("aria-label",(back?"Ver foto: ":"Ver detalles: ")+item.title);
 };
 const interact=()=>{touched=true;show(!isBack);};
 toggle.onclick=interact;
 scene.onclick=()=>{if(!getSelection()?.toString())interact();};
 card.addEventListener("keydown",event=>{
   if(event.key==="Escape"&&isBack){touched=true;show(false);}
 });
 const slot=$("feed").querySelectorAll(".flip-poster").length%3;
 flipHandlers.set(card,()=>{
   if(reducedFlips.matches||matchMedia("(max-width: 625px)").matches)return;
   setTimeout(()=>{
     if(!touched&&!reducedFlips.matches&&card.getBoundingClientRect().bottom>0 && card.getBoundingClientRect().top<innerHeight)show(true);
   },700+slot*175);
 });
 return ()=>flipObserver?.observe(card);
}
function display(item){
 const card=element("article",null,"entry");
 const isVideo=item.kind==="video";
 const image=element("img");image.alt="Foto del recuerdo: "+item.title;
 const media=isVideo?element("button","Cargar video","media-placeholder"):image;
 if(isVideo)media.type="button";
 const text=element("div",null,"copy");
 text.append(element("div",dateLabel(item.memory_date)+" · "+item.author,"stamp"),element("h3",item.title),element("p",item.description));
 if(isVideo)text.prepend(element("span","Video","feed-badge"));
 if(owner){
   const del=element("button","Quitar publicación","secondary");del.type="button";
   del.onclick=async()=>{if(!confirm("¿Quitar este recuerdo y su archivo del álbum?"))return;del.disabled=true;try{await request("id="+encodeURIComponent(item.id),"DELETE");await load();}catch(e){$("feedStatus").textContent=e.message;del.disabled=false;}};
   text.append(del);
 }
 const watchFlip=publicHome&&!isVideo&&$("feed").classList.contains("poster-feed")?poster(card,image,text,item):null;
 if(!watchFlip)card.append(media,text);
 $("feed").append(card);
 watchFlip?.();
 async function showMedia(){
   try{
     const blob=await request("id="+encodeURIComponent(item.id),"GET",undefined,true);
     if(!card.isConnected)return;
     const url=URL.createObjectURL(blob);assets.add(url);
     if(isVideo){
       const player=element("video");player.controls=true;player.playsInline=true;player.preload="metadata";
       player.setAttribute("aria-label","Video del recuerdo: "+item.title);
       player.onerror=()=>{if(player.isConnected){media.disabled=false;media.textContent="Video no compatible. Intentar de nuevo";player.replaceWith(media);URL.revokeObjectURL(url);assets.delete(url);}};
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
   $("locked").hidden=true;$("inside").hidden=false;
   if($("heroNew"))$("heroNew").hidden=false;if($("goNew"))$("goNew").hidden=false;
   if(!append){flipObserver?.disconnect();observer?.disconnect();for(const url of assets)URL.revokeObjectURL(url);assets.clear();$("feed").replaceChildren();}
   if(!append && document.getElementById("photo-box-root")) {
     const prints=result.items.filter(item=>item.kind!=="video").slice(0,3).map(item=>({
       id:item.id,title:item.title,caption:item.description,alt:"Foto del recuerdo: "+item.title,
       src:"/api/compartido?id="+encodeURIComponent(item.id)
     }));
     window.dispatchEvent(new CustomEvent("memoroll:prints",{detail:prints}));
   }
   result.items.forEach(display);
   $("more").hidden=!result.more;
   $("feedStatus").textContent=$("feed").children.length?"":"Todavía no hay recuerdos. Comparte el primero.";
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
async function encodeMedia(file){
 const isVideo=publicHome&&(file?.type==="video/mp4"||((!file?.type||file.type==="application/octet-stream")&&/\.mp4$/i.test(file?.name||"")));
 if(!isVideo)return {photo:await encodePhoto(file),kind:"photo"};
 if(!file.size||file.size>2*1024*1024)throw Error("El video debe ser MP4 y pesar hasta 2 MB.");
 const url=URL.createObjectURL(file);
 try{
   await new Promise((resolve,reject)=>{
     const video=document.createElement("video");
     let timer=setTimeout(()=>finish(false),7000);
     const finish=ok=>{clearTimeout(timer);video.onloadedmetadata=video.onerror=null;video.removeAttribute("src");video.load();ok?resolve():reject(Error("No pude abrir el video. Prueba con un MP4 en formato H.264."));};
     video.preload="metadata";video.onloadedmetadata=()=>finish(video.videoWidth>0&&video.duration>0);video.onerror=()=>finish(false);video.src=url;
   });
   const data=await photoDataUrl(file);
   return {photo:data.split(",")[1],kind:"video"};
 }finally{URL.revokeObjectURL(url);}
}
if($("memory"))$("memory").onsubmit=async e=>{
 e.preventDefault();const form=e.currentTarget,button=form.querySelector("button"),values=new FormData(form);
 button.disabled=true;$("formStatus").textContent="Guardando el recuerdo…";
 try{
   const media=await encodeMedia(values.get("photo"));
   const record=Object.fromEntries(["title","description","author","memory_date"].map(k=>[k,values.get(k).trim()]));
   if(!record.title||!record.description)throw Error("Escribe un título y una descripción.");
   await request("","POST",{...record,...media});form.reset();$("formStatus").textContent="Recuerdo publicado.";await load();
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
