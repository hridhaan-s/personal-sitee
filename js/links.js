(function(){
"use strict";
var host=document.getElementById("socialGroups");
function safeUrl(value){try{var u=new URL(value,location.origin);return u.protocol==="https:"||u.protocol==="mailto:"?u.href:null}catch(e){return null}}
function make(tag,cls,text){var el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el}
function initial(name){return make("span","social-logo social-initial",(name||"?").charAt(0).toUpperCase())}
function render(links){
 host.textContent="";
 var groups={},i=0;
 links.filter(function(x){return x&&x.enabled!==false&&safeUrl(x.url)}).sort(function(a,b){return (a.order||0)-(b.order||0)}).forEach(function(item){var key=item.category||"Socials";(groups[key]||(groups[key]=[])).push(item)});
 var order=["Socials","Email","Elsewhere"];
 Object.keys(groups).sort(function(a,b){var x=order.indexOf(a),y=order.indexOf(b);return (x<0?99:x)-(y<0?99:y)}).forEach(function(category){
   var section=make("section","social-section"),heading=make("h2","",category),list=make("div","social-list");
   heading.style.setProperty("--i",i++);
   groups[category].forEach(function(item){
     var a=make("a","social-link");a.href=safeUrl(item.url);a.style.setProperty("--i",i++);
     if(!item.url.toLowerCase().startsWith("mailto:")){a.target="_blank";a.rel="noopener noreferrer"}
     if(item.description)a.title=item.description;
     var logo=safeUrl(item.logo||"");
     if(logo){var img=make("img","social-logo");img.src=logo;img.alt="";img.width=18;img.height=18;img.decoding="async";img.onerror=function(){img.replaceWith(initial(item.name))};a.append(img)}
     else a.append(initial(item.name));
     var arrow=make("span","social-arrow","↗");arrow.setAttribute("aria-hidden","true");
     a.append(make("span","social-name",item.name),make("span","social-handle",item.handle||""),arrow);
     list.appendChild(a);
   });
   section.append(heading,list);host.appendChild(section);
 });
 if(!host.children.length){host.appendChild(make("p","empty","No public links have been added yet."));return}
 glide();
}
function glide(){
 var glow=make("div","social-glow");glow.setAttribute("aria-hidden","true");host.prepend(glow);
 var on=false;
 function move(row,focus){
   var top=row.getBoundingClientRect().top-host.getBoundingClientRect().top;
   if(!on){glow.classList.add("is-snap");glow.style.transform="translateY("+top+"px)";glow.style.height=row.offsetHeight+"px";void glow.offsetWidth;glow.classList.remove("is-snap")}
   else{glow.style.transform="translateY("+top+"px)";glow.style.height=row.offsetHeight+"px"}
   on=true;glow.classList.add("is-on");glow.classList.toggle("is-focus",!!focus);
 }
 function hide(){on=false;glow.classList.remove("is-on","is-focus")}
 host.addEventListener("pointerover",function(e){var row=e.target.closest(".social-link");if(row&&e.pointerType!=="touch")move(row,false)});
 host.addEventListener("pointerleave",function(){if(!host.contains(document.activeElement))hide()});
 host.addEventListener("focusin",function(e){var row=e.target.closest(".social-link");if(row&&row.matches(":focus-visible"))move(row,true)});
 host.addEventListener("focusout",function(e){if(!host.contains(e.relatedTarget))hide()});
}
fetch("/api/memo?socials=1",{cache:"no-store"}).then(function(r){if(!r.ok)throw new Error("Unable to load socials");return r.json()}).then(function(d){render(d.links||[])}).catch(function(){host.textContent="Social links are temporarily unavailable. Please refresh."});
})();
