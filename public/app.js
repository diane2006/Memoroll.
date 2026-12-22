"use strict";
const $=id=>document.getElementById(id);
const isAdminPage=document.documentElement.dataset.admin==="true";
const publicHome=document.documentElement.dataset.public==="true";
const demo=document.documentElement.dataset.demo==="true";
let invite="", admin="", page=0, owner=false, busy=false;
const assets=new Set();
function session(action,key,value){try{return value===undefined?sessionStorage[action](key):sessionStorage[action](key,value);}catch{return null;}}
const fragment=new URLSearchParams(location.hash.slice(1));
if(publicHome && fragment.has("invite")){
 location.replace("/privado.html"+location.hash);
}else if(!publicHome && !isAdminPage && fragment.has("invite")){
 invite=fragment.get("invite")||"";
 session("setItem","memorollInvite",invite);
 history.replaceState(null,"",location.pathname+location.search);
}else if(!publicHome && !isAdminPage)invite=session("getItem","memorollInvite")||"";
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
 const headers={"x-memoroll-invite":invite,"x-memoroll-admin":admin};
 if(body)headers["Content-Type"]="application/json";
 const endpoint=publicHome || (isAdminPage && $("scope").value==="public") ? "/api/compartido" : "/api/album";
 const response=await fetch(endpoint+(params?"?"+params:""),{method,headers,body:body?JSON.stringify(body):undefined,cache:"no-store"});
 if(!response.ok){let message="No se pudo acceder al álbum.";try{message=(await response.json()).error||message;}catch{}throw Error(message);}
 return photo?response.blob():response.json();
}
const photos=new WeakMap();
const observer="IntersectionObserver" in window?new IntersectionObserver(entries=>{
 for(const entry of entries)if(entry.isIntersecting){observer.unobserve(entry.target);photos.get(entry.target)?.();}
},{rootMargin:"160px"}):null;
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
 card.append(media,text);$("feed").append(card);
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
 busy=true;$("more").disabled=true;if($("scope"))$("scope").disabled=true;
 try{
   const next=append?page+1:0;
   const result=await request("page="+next);
   if(isAdminPage&&!result.owner)throw Error("Ingresa tu clave de administración.");
   page=next;owner=(isAdminPage||demo)&&result.owner;
   $("locked").hidden=true;$("inside").hidden=false;
   if($("heroNew"))$("heroNew").hidden=false;if($("goNew"))$("goNew").hidden=false;
   if(!append){observer?.disconnect();for(const url of assets)URL.revokeObjectURL(url);assets.clear();$("feed").replaceChildren();}
   result.items.forEach(display);
   $("more").hidden=!result.more;
   $("feedStatus").textContent=$("feed").children.length?"":"Todavía no hay recuerdos. Comparte el primero.";
 }catch(e){if($("inside").hidden)$("lockMessage").textContent=e.message;else $("feedStatus").textContent=e.message;}
 finally{busy=false;$("more").disabled=false;if($("scope"))$("scope").disabled=false;}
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
async function encodePhoto(file){
 const supported=["image/jpeg","image/png","image/webp"];
 const unnamedType=!file?.type || file.type==="application/octet-stream";
 const validName=/\.(jpe?g|png|webp)$/i.test(file?.name||"");
 if(!file?.size || file.size>12*1024*1024 || (!supported.includes(file.type)&&!(unnamedType&&validName)))throw Error("Elige una foto JPG, PNG o WebP de hasta 12 MB.");
 let url, image;
 try{
   try{
     url=URL.createObjectURL(file);
     image=await loadPhotoImage(url);
   }catch{
     try{
       if(typeof createImageBitmap==="function")image=await createImageBitmap(file);
     }catch{}
     if(!image){
       try{image=await loadPhotoImage(await photoDataUrl(file));}
       catch{throw Error("No pude abrir esta foto. En Android, abre la invitación en Chrome y elige una foto descargada al celular. Si sigue sin abrir, guarda una copia JPG o PNG desde tu galería.");}
     }
   }
   if(!image.width||!image.height)throw Error("Esta foto no se pudo leer. Prueba con otra.");
   const size=Math.min(1,1280/Math.max(image.width,image.height));
   const canvas=element("canvas");canvas.width=Math.max(1,Math.round(image.width*size));canvas.height=Math.max(1,Math.round(image.height*size));
   const ctx=canvas.getContext("2d");ctx.fillStyle="white";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
   for(const quality of [.82,.67,.48]){const data=canvas.toDataURL("image/jpeg",quality).split(",")[1];if(data?.length<=1200000)return data;}
   throw Error("La imagen quedó demasiado grande. Prueba con otra foto.");
 }finally{image?.close?.();if(url)URL.revokeObjectURL(url);}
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
if($("heroNew"))$("heroNew").hidden=!publicHome&&!invite&&!demo;if($("goNew"))$("goNew").hidden=!publicHome&&!invite&&!demo;
if($("demoBanner"))$("demoBanner").hidden=!demo;
if(demo)$("adminStatus").textContent="Clave de moderación de la vista previa: demo";
if($("scope"))$("scope").onchange=()=>{observer?.disconnect();$("feed").replaceChildren();$("more").hidden=true;load();};
if(invite||demo||(publicHome&&!fragment.has("invite")))load();
