import {env} from 'cloudflare:workers';
import {chatGPTSignInPath,chatGPTSignOutPath} from '../app/chatgpt-auth';
import dashboard from '../app/admin/admin.html?raw';
import authentication from '../app/admin/auth.html?raw';
import {resolveAdmin,ownerIdentity} from './admin-auth.mjs';
import {hardenResponse} from './security';
export async function adminPage(req:Request,mode='dashboard'){
 const e=env as any;
 if(mode==='dashboard'){
  const admin=await resolveAdmin(req,e,e.DB);
  if(!admin)return hardenResponse(req,new Response(null,{status:303,headers:{Location:'/admin/login'}}));
  const signout=admin.mode==='owner'?chatGPTSignOutPath('/admin/login'):'/admin/login';
  return hardenResponse(req,new Response(dashboard.replace('{{OWNER_SIGNOUT}}',signout),{headers:{'Content-Type':'text/html; charset=utf-8'}}));
 }
 if(mode==='login'&&await resolveAdmin(req,e,e.DB,{owner:false}))return hardenResponse(req,new Response(null,{status:303,headers:{Location:'/admin'}}));
 const hostedChatGpt=e.STORE_HOSTED_AUTH==='chatgpt';
 let hasOwner=false;
 if(!hostedChatGpt&&e.DB){
  try{hasOwner=Boolean(await e.DB.prepare("SELECT id FROM admin_users WHERE role='owner' LIMIT 1").first())}catch{hasOwner=false}
 }
 if(mode==='bootstrap'&&hasOwner)return hardenResponse(req,new Response(null,{status:303,headers:{Location:'/admin/login'}}));
 let owner='';
 if(hostedChatGpt){
  owner=ownerIdentity(req,e)?'<a class="owner-entry" href="/admin">Continue as site owner →</a>':'<a class="owner-entry" href="'+chatGPTSignInPath('/admin')+'" target="_top">Site owner? Sign in with ChatGPT →</a>';
 }else if(hasOwner){
  owner='<p class="small-copy">Site owner? Sign in above with your owner username and password.</p>';
 }else if(typeof e.STORE_OWNER_BOOTSTRAP_SECRET==='string'&&e.STORE_OWNER_BOOTSTRAP_SECRET.length>=32){
  owner='<a class="owner-entry" href="/admin/bootstrap">First-time setup? Claim owner access →</a>';
 }else{
  owner='<p class="small-copy">Site owner? Configure <code>STORE_OWNER_BOOTSTRAP_SECRET</code> in hosting settings to bootstrap owner access.</p>';
 }
 return hardenResponse(req,new Response(authentication.replaceAll('{{MODE}}',mode).replace('{{OWNER_ENTRY}}',owner),{headers:{'Content-Type':'text/html; charset=utf-8'}}));
}
