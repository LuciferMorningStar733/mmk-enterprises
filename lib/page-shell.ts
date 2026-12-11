import html from '../app/store.html?raw';
import {baseSecurityHeaders, isPrivateOrNoindexPath} from './security';

const names:Record<string,string>={catalogues:'Supplier catalogues',about:'About MMK Enterprises',contact:'Contact',orders:'Your order history',delivery:'Delivery',returns:'Returns & cancellation',privacy:'Privacy',terms:'Terms','preview-info':'About this preview'};
const escape=(s:string)=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]||c));

function formatPriceStatus(product: any): string {
  if (product.pricePending) {
    return product.priceRange ? `Reference MRP ₹${product.priceRange} (variant/size dependent — enquiry only)` : 'Price on request (enquiry only)';
  }
  if (typeof product.price === 'number' && product.price > 0) {
    const label = product.approvedForSale ? 'Selling price' : 'Reference MRP';
    return `${label}: ₹${product.price.toLocaleString('en-IN')}`;
  }
  return 'Contact MMK Enterprises for pricing';
}

export function pageResponse(request:Request,kind='home',status=200,product?:any){
  let content=html;
  const reqUrl=new URL(request.url);
  const path=reqUrl.pathname;
  const noindex=status>=400||isPrivateOrNoindexPath(path)||kind==='orders'||kind==='preview-info';
  let title='MMK Enterprises — Electrical products in Hyderabad';
  let description='Explore real electrical products and a living interactive showroom from MMK Enterprises, Hyderabad. Fans, switches, sockets, lighting and electrical essentials.';

  if(kind!=='home'){
    const name=kind==='product'?(product?.name||'Product details'):names[kind];
    if(!name)return new Response('Not found',{status:404});
    title=(kind==='product'&&product?.brand?`${name} — ${product.brand}`:name)+' | MMK Enterprises';
    if(kind==='product'&&product){
      const rawDesc=product.sellingPoint||product.description||`${product.name} by ${product.brand||'MMK Enterprises'} in ${product.category||'Electricals'}.`;
      description=String(rawDesc).slice(0,158);
    }
    const a=content.indexOf('<!--HOME_START-->'),b=content.indexOf('<!--HOME_END-->')+'<!--HOME_END-->'.length;
    let bodyHtml='';
    if(kind==='product'&&product){
      const img=product.image?(product.image.startsWith('/')?product.image:'/'+product.image):'';
      const features=Array.isArray(product.features)?product.features.slice(0,4).map((f:string)=>`<li>${escape(f)}</li>`).join(''):'';
      bodyHtml=`<section class="page-section"><p class="eyebrow">${escape(product.brand||'MMK Enterprises')} · ${escape(product.category||'Electricals')}</p><h1>${escape(product.name)}</h1><p class="page-intro">${escape(product.sellingPoint||product.description||'')}</p><p><strong>${escape(formatPriceStatus(product))}</strong></p>${img?`<p><img src="${escape(img)}" alt="${escape(product.name)}" width="480" height="480" style="max-width:100%;height:auto"></p>`:''}${features?`<ul>${features}</ul>`:''}<p class="page-intro">Loading full interactive options…</p></section>`;
    }else{
      bodyHtml=`<section class="page-section"><p class="eyebrow">MMK Enterprises · Hyderabad</p><h1>${escape(name)}</h1><p class="page-intro">Loading your selection…</p></section>`;
    }
    content=content.slice(0,a)+bodyHtml+content.slice(b);
  }

  const canonicalUrl=reqUrl.origin+path;
  content=content
    .replace(/<title>.*?<\/title>/,'<title>'+escape(title)+'</title>')
    .replace(/<meta name="description" content=".*?">/,'<meta name="description" content="'+escape(description)+'">')
    .replace(/<meta name="robots" content=".*?">/,'<meta name="robots" content="'+(noindex?'noindex,nofollow':'index,follow')+'">'+(!noindex?`<link rel="canonical" href="${escape(canonicalUrl)}"><meta property="og:title" content="${escape(title)}"><meta property="og:description" content="${escape(description)}"><meta property="og:type" content="${kind==='product'?'product':'website'}"><meta property="og:url" content="${escape(canonicalUrl)}"><meta property="og:image" content="${escape(reqUrl.origin+'/og-image.png')}"><meta name="twitter:card" content="summary"><script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"MMK Enterprises","url":"https://mmkenterprises.in","email":"support@mmkenterprises.in","telephone":"+91-86886-79800","address":{"@type":"PostalAddress","addressLocality":"Hyderabad","addressCountry":"IN"}}</script>`:''));

  const headers:Record<string,string>={...baseSecurityHeaders};
  if(noindex)headers['X-Robots-Tag']='noindex, nofollow, noarchive';
  if(reqUrl.protocol==='http:')headers['Content-Security-Policy']=headers['Content-Security-Policy'].replace('; upgrade-insecure-requests','');
  return new Response(content,{status,headers:{...headers,'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
}
