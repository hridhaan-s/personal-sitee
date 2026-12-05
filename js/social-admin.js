(function(){
"use strict";
var $=function(id){return document.getElementById(id)},token=null,links=[];
try{token=localStorage.getItem("memo-token")}catch(e){}
function request(method,body,query){return fetch("/api/memo"+(query||""),{method:method,headers:Object.assign({"Content-Type":"application/json"},token?{Authorization:"Bearer "+token}:{}),body:body?JSON.stringify(body):undefined,cache:"no-store"}).then(function(r){return r.json().then(function(d){if(!r.ok)throw new Error(d.error||"Request failed");return d})})}
function showLogin(){ $("login").hidden=false;$("app").hidden=true; }
function showApp(){ $("login").hidden=true;$("app").hidden=false;render(); }
function load(){return request("GET",null,"?admin=socials").then(function(d){links=d.links||[];showApp()})}
function login(e){e.preventDefault();$("loginBtn").disabled=true;$("loginError").textContent="";request("POST",{action:"login",password:$("password").value}).then(function(d){token=d.token;try{localStorage.setItem("memo-token",token)}catch(e){};return load()}).catch(function(e){$("loginError").textContent=e.message}).finally(function(){$("loginBtn").disabled=false})}
$("loginForm").addEventListener("submit",login);
function initials(s){return String(s||"?").trim().split(/\\s+/).slice(0,2).map(function(x){return x[0]||""}).join("").toUpperCase()}
function make(tag,cls,txt){var el=document.createElement(tag);if(cls)el.className=cls;if(txt!==undefined)el.textContent=txt;return el}
function field(item,key,label,wide){var wrap=make("label",wide?"wide":"",label);var input=make("input","sa-field");input.value=item[key]||"";input.dataset.key=key;input.placeholder=label;wrap.appendChild(input);return wrap}
function render(){
var host=$("list");host.textContent="";$("count").textContent=links.length+" link"+(links.length===1?"":"s");
if(!links.length)host.appendChild(make("div","sa-empty","Your links page is empty. Add your first social profile."));
links.forEach(function(item,index){
var card=make("article","sa-item");card.dataset.id=item.id;
var head=make("div","sa-item-head"),preview=make("div","sa-preview");
if(item.logo){var img=make("img");img.src=item.logo;img.alt="";preview.appendChild(img)}else preview.textContent=initials(item.name);
head.append(preview,make("div","sa-item-title",item.name||"New social"));
var actions=make("div","sa-item-actions");
[["↑",-1],["↓",1],["Duplicate","duplicate"],["Remove","remove"]].forEach(function(x){var b=make("button","sa-button",x[0]);b.type="button";b.addEventListener("click",function(){if(x[1]==="remove"){links.splice(index,1);render()}else if(x[1]==="duplicate"){var copy=Object.assign({},item,{id:"social-"+Date.now(),name:(item.name||"Social")+" copy"});links.splice(index+1,0,copy);render()}else{var j=index+x[1];if(j<0||j>=links.length)return;var tmp=links[index];links[index]=links[j];links[j]=tmp;render()}});actions.appendChild(b)});
head.appendChild(actions);card.appendChild(head);
var fields=make("div","sa-fields");
fields.append(field(item,"name","PLATFORM NAME"),field(item,"handle","HANDLE / DISPLAY TEXT"),field(item,"url","DESTINATION URL",true),field(item,"category","GROUP (e.g. Social, Community, Contact)"),field(item,"description","SHORT DESCRIPTION"));
var logoWrap=make("label","wide","LOGO (SVG, PNG or image URL)"),row=make("div","sa-logo-row"),logoInput=make("input","sa-field");logoInput.value=item.logo||"";logoInput.placeholder="Upload a logo or paste an HTTPS image URL";logoInput.dataset.key="logo";var file=document.createElement("input");file.type="file";file.accept=".svg,.png,image/svg+xml,image/png";file.className="sa-file";var upload=make("span","sa-upload","Upload file");upload.tabIndex=0;upload.setAttribute("role","button");upload.addEventListener("click",function(){file.click()});upload.addEventListener("keydown",function(e){if(e.key==="Enter"||e.key===" ")file.click()});file.addEventListener("change",function(){var f=file.files&&file.files[0];if(!f)return;if(f.size>4*1024*1024){alert("Please keep logos under 4 MB.");return}var reader=new FileReader();reader.onload=function(){var base=String(reader.result).split(",")[1];$("status").textContent="Uploading logo…";request("POST",{action:"upload",type:f.type,data:base}).then(function(d){logoInput.value=d.url;$("status").textContent="Logo uploaded — save changes to publish";}).catch(function(e){$("status").textContent=e.message})};reader.readAsDataURL(f)});row.append(logoInput,upload,file);logoWrap.appendChild(row);fields.appendChild(logoWrap);card.appendChild(fields);
var meta=make("div","sa-meta"),enabledLabel=make("label");var check=document.createElement("input");check.type="checkbox";check.checked=item.enabled!==false;check.dataset.key="enabled";enabledLabel.append(check,document.createTextNode("Visible on public page"));meta.append(enabledLabel,make("span","","Order "+(index+1)));card.appendChild(meta);host.appendChild(card);
});
$("status").textContent="All changes saved";
}
function collect(){return Array.from($("list").querySelectorAll(".sa-item")).map(function(card){var old=links.find(function(x){return x.id===card.dataset.id})||{};var out=Object.assign({},old);card.querySelectorAll("[data-key]").forEach(function(el){out[el.dataset.key]=el.type==="checkbox"?el.checked:el.value.trim()});return out})}
$("addBtn").addEventListener("click",function(){links.push({id:"social-"+Date.now(),name:"New social",handle:"",url:"https://",category:"Social",description:"",logo:"",enabled:true});render();var first=$("list").lastElementChild.querySelector('[data-key="name"]');if(first)first.focus()});
$("saveBtn").addEventListener("click",function(){links=collect();$("status").textContent="Saving…";$("saveBtn").disabled=true;request("POST",{action:"socials",links:links}).then(function(d){links=d.links||links;render();$("status").textContent="Saved and published ✓"}).catch(function(e){$("status").textContent=e.message}).finally(function(){$("saveBtn").disabled=false})});
$("logoutBtn").addEventListener("click",function(){token=null;try{localStorage.removeItem("memo-token")}catch(e){}showLogin()});
if(token){load().catch(function(){showLogin()})}else showLogin();
})();