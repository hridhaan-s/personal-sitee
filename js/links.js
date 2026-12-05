(function(){
  "use strict";
  var host=document.getElementById("socialGroups");
  var toggle=document.getElementById("themeToggle");
  if(toggle) toggle.addEventListener("click",function(){
    var next=document.documentElement.dataset.theme==="light"?"dark":"light";
    document.documentElement.dataset.theme=next;
    try{localStorage.setItem("theme",next)}catch(e){}
    document.dispatchEvent(new CustomEvent("themechange"));
  });
  function initials(s){return String(s||"?").trim().split(/\\s+/).slice(0,2).map(function(x){return x[0]||""}).join("").toUpperCase()}
  function safeUrl(s){try{var u=new URL(s,location.origin);return (u.protocol==="https:"||u.protocol==="mailto:")?u.href:null}catch(e){return null}}
  function render(links){
    host.textContent="";
    var groups={};
    links.filter(function(x){return x&&x.enabled!==false&&safeUrl(x.url)}).sort(function(a,b){return (a.order||0)-(b.order||0)}).forEach(function(x){var c=x.category||"Social";(groups[c]||(groups[c]=[])).push(x)});
    var names=Object.keys(groups);
    if(!names.length){host.innerHTML='<p class="links-empty">No public links have been added yet.</p>';return}
    names.forEach(function(category){
      var section=document.createElement("section");section.className="social-group";
      var heading=document.createElement("h2");heading.textContent=category;section.appendChild(heading);
      var grid=document.createElement("div");grid.className="social-grid";
      groups[category].forEach(function(item){
        var a=document.createElement("a");a.className="social-card";a.href=safeUrl(item.url);a.target="_blank";a.rel="noopener noreferrer";
        var logo=document.createElement("span");logo.className="social-logo";
        if(item.logo){var img=document.createElement("img");img.src=item.logo;img.alt="";img.loading="lazy";img.onerror=function(){logo.textContent=initials(item.name)};logo.appendChild(img)}else logo.textContent=initials(item.name);
        var copy=document.createElement("span");copy.className="social-copy";
        var name=document.createElement("span");name.className="social-name";name.textContent=item.name;
        var handle=document.createElement("span");handle.className="social-handle";handle.textContent=item.handle||item.description||item.url;
        copy.append(name,handle);
        var arrow=document.createElement("span");arrow.className="social-arrow";arrow.setAttribute("aria-hidden","true");arrow.textContent="↗";
        a.append(logo,copy,arrow);grid.appendChild(a);
      });
      section.appendChild(grid);host.appendChild(section);
    });
  }
  fetch("/api/memo?socials=1",{cache:"no-store"}).then(function(r){if(!r.ok)throw new Error("Could not load links");return r.json()}).then(function(d){render(d.links||[])}).catch(function(){host.innerHTML='<p class="links-empty">Links are taking a moment to load. Please refresh shortly.</p>'});
})();