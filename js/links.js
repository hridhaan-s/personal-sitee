(function(){
"use strict";
var host=document.getElementById("socialGroups");
function safeUrl(value){try{var u=new URL(value,location.origin);return u.protocol==="https:"||u.protocol==="mailto:"?u.href:null}catch(e){return null}}
function make(tag,cls,text){var el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el}
function render(links){
 host.textContent="";
 var groups={};
 links.filter(function(x){return x&&x.enabled!==false&&safeUrl(x.url)}).sort(function(a,b){return (a.order||0)-(b.order||0)}).forEach(function(item){var key=item.category||"Socials";(groups[key]||(groups[key]=[])).push(item)});
 var order=["Socials","Email","Elsewhere"];
 Object.keys(groups).sort(function(a,b){var x=order.indexOf(a),y=order.indexOf(b);return (x<0?99:x)-(y<0?99:y)}).forEach(function(category){
   var section=make("section","social-section"),heading=make("h2","",category),list=make("div","social-list");
   groups[category].forEach(function(item){
     var a=make("a","social-link");a.href=safeUrl(item.url);if(!item.url.toLowerCase().startsWith("mailto:")){a.target="_blank";a.rel="noopener noreferrer"}
     var name=make("span","social-name",item.name),handle=make("span","social-handle",item.handle||""),arrow=make("span","social-arrow","↗");arrow.setAttribute("aria-hidden","true");
     var logo=safeUrl(item.logo||"");
     if(logo){var img=make("img","social-logo");img.src=logo;img.alt="";img.width=18;img.height=18;img.loading="lazy";img.decoding="async";img.onerror=function(){img.replaceWith(make("span","social-logo social-initial",(item.name||"?").charAt(0).toUpperCase()))};a.append(img)}
     else a.append(make("span","social-logo social-initial",(item.name||"?").charAt(0).toUpperCase()));
     a.append(name,handle,arrow);list.appendChild(a);
   });
   section.append(heading,list);host.appendChild(section);
 });
 if(!host.children.length)host.appendChild(make("p","empty","No public links have been added yet."));
}
fetch("/api/memo?socials=1",{cache:"no-store"}).then(function(r){if(!r.ok)throw new Error("Unable to load socials");return r.json()}).then(function(d){render(d.links||[])}).catch(function(){host.textContent="Social links are temporarily unavailable. Please refresh."});
})();