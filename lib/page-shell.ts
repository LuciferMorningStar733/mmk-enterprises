import html from '../app/store.html?raw';
import {baseSecurityHeaders, isPrivateOrNoindexPath} from './security';
import {serializeJsonLd, productStructuredData} from './public-page-seo.mjs';

const names:Record<string,string>={catalogues:'Supplier catalogues',about:'About MMK Enterprises',contact:'Contact',orders:'Your order history',delivery:'Delivery',returns:'Returns & cancellation',privacy:'Privacy',terms:'Terms',boq:'Electrical BOQ Builder','preview-info':'About this preview'};
const escape=(s:string)=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]||c));

function formatPriceStatus(product: any): string {
  if (product.pricePending) {
    return Number.isFinite(product.priceRange?.min) && Number.isFinite(product.priceRange?.max) && product.priceRange.min > 0 && product.priceRange.max >= product.priceRange.min ? `Reference MRP ₹${product.priceRange.min.toLocaleString('en-IN')}–₹${product.priceRange.max.toLocaleString('en-IN')} (variant/size dependent — enquiry only)` : 'Price on request (enquiry only)';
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
      bodyHtml=`<section class="page-section product-detail"><p class="eyebrow">${escape(product.brand||'MMK Enterprises')} · ${escape(product.category||'Electricals')}</p><h1>${escape(product.name)}</h1><p class="page-intro">${escape(product.sellingPoint||product.description||'')}</p><p><strong>${escape(formatPriceStatus(product))}</strong></p>${img?`<p><img src="${escape(img)}" alt="${escape(product.name)}" width="480" height="480" style="max-width:480px;width:100%;height:auto;object-fit:contain;background:#fff;border-radius:10px;padding:14px"></p>`:''}</section>`;
    }else if(kind==='catalogues'){
      bodyHtml=`<section class="page-section catalogue-page"><p class="eyebrow">FROM OUR SUPPLIERS</p><h1>A closer look. Every considered detail.</h1><p class="page-intro">Browse the supplier PDFs behind our collection. Confirm current prices, stock and specifications with MMK Enterprises before ordering.</p></section>`;
    }else if(kind==='orders'){
      bodyHtml=`<section class="page-section"><p class="eyebrow">MMK Enterprises · Hyderabad</p><h1>Your order history</h1><p class="page-intro">Orders placed from this browser appear here.</p><a class="button primary" href="/#collection">Browse collection ↗</a></section>`;
    }else if(kind==='boq'){
      bodyHtml=`<section class="page-section"><p class="eyebrow">PROJECT PLANNING · HYDERABAD</p><h1>Room-by-Room BOQ Builder</h1><p class="page-intro">Loading your project estimator…</p></section>`;
    }else if(kind==='contact'){
      bodyHtml=`<section class="page-section"><p class="eyebrow">Online-Only Digital Electrical Showroom</p><h1>Your space.<br>Our next conversation.</h1><p class="page-intro">Hyderabad, Telangana, India · +91 86886 79800 · support@mmkenterprises.in</p></section>`;
    }else{
      bodyHtml=`<section class="page-section"><p class="eyebrow">MMK Enterprises · Hyderabad</p><h1>${escape(name)}</h1></section>`;
    }
    content=content.slice(0,a)+bodyHtml+content.slice(b);
    content=content.replace('</head>','<style>:root{--bg:#080a10;--alt:#10131d;--panel:#171d2a;--text:#f0f2f8;--muted:#a1abc0;--border:rgba(255,255,255,.1)}html,body{margin:0;background:#080a10;color:#f0f2f8;font-family:\'DM Sans\',Arial,sans-serif}.page-section{max-width:1120px;margin:auto;padding:55px 5% 85px;min-height:60vh}.header{height:83px;display:flex;align-items:center;padding:0 5%;justify-content:space-between;border-bottom:1px solid rgba(255,255,255,.1);background:rgba(8,10,16,.8)}</style></head>');
  }

  const canonicalUrl=reqUrl.origin+path;
  const ogImg=kind==='product'&&product?.image?reqUrl.origin+(product.image.startsWith('/')?product.image:'/'+product.image):reqUrl.origin+'/og-image.png';
  const productLd=kind==='product'&&product?`<script type="application/ld+json">${serializeJsonLd(productStructuredData(product,ogImg,description,canonicalUrl))}</script>`:'';
  content=content
    .replace(/<title>.*?<\/title>/,()=>'<title>'+escape(title)+'</title>')
    .replace(/<meta name="description" content=".*?">/,()=>'<meta name="description" content="'+escape(description)+'">')
    .replace(/<meta name="robots" content=".*?">/,()=>'<meta name="robots" content="'+(noindex?'noindex,nofollow':'index,follow')+'">'+(!noindex?`<link rel="canonical" href="${escape(canonicalUrl)}"><meta property="og:title" content="${escape(title)}"><meta property="og:description" content="${escape(description)}"><meta property="og:type" content="${kind==='product'?'product':'website'}"><meta property="og:url" content="${escape(canonicalUrl)}"><meta property="og:image" content="${escape(ogImg)}"><meta name="twitter:card" content="${kind==='product'?'summary_large_image':'summary'}"><script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"MMK Enterprises","url":"https://mmkenterprises.in","email":"support@mmkenterprises.in","telephone":"+91-86886-79800","address":{"@type":"PostalAddress","addressLocality":"Hyderabad","addressCountry":"IN"}}</script>${productLd}`:''));

  const headers:Record<string,string>={...baseSecurityHeaders};
  if(noindex)headers['X-Robots-Tag']='noindex, nofollow, noarchive';
  if(reqUrl.protocol==='http:')headers['Content-Security-Policy']=headers['Content-Security-Policy'].replace('; upgrade-insecure-requests','');
  return new Response(content,{status,headers:{...headers,'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
}
