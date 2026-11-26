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
  return hardenResponse(req,new Response(dashboard.replace('{{OWNER_SIGNOUT}}',chatGPTSignOutPath('/admin/login')),{headers:{'Content-Type':'text/html; charset=utf-8'}}));
 }
 if(mode==='login'&&await resolveAdmin(req,e,e.DB,{owner:false}))return hardenResponse(req,new Response(null,{status:303,headers:{Location:'/admin'}}));
 const owner=ownerIdentity(req,e)?'<a class="owner-entry" href="/admin">Continue as site owner →</a>':'<a class="owner-entry" href="'+chatGPTSignInPath('/admin')+'" target="_top">Site owner? Sign in with ChatGPT →</a>';
 return hardenResponse(req,new Response(authentication.replaceAll('{{MODE}}',mode).replace('{{OWNER_ENTRY}}',owner),{headers:{'Content-Type':'text/html; charset=utf-8'}}));
}
