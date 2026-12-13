export const baseSecurityHeaders: Record<string, string> = {
 'Content-Security-Policy': "default-src 'self'; script-src 'self' https://checkout.razorpay.com https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://*.razorpay.com; connect-src 'self' https://*.razorpay.com https://*.razorpay.in https://cloudflareinsights.com; frame-src 'self' https://*.razorpay.com https://*.razorpay.in; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests",
 'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'strict-origin-when-cross-origin','Permissions-Policy':'camera=(self), microphone=(), geolocation=()','Strict-Transport-Security':'max-age=31536000; includeSubDomains; preload','Cross-Origin-Resource-Policy':'same-origin','Cross-Origin-Opener-Policy':'same-origin-allow-popups','X-DNS-Prefetch-Control':'off','X-Permitted-Cross-Domain-Policies':'none'
};

export const securityHeaders = {
 ...baseSecurityHeaders,
 'X-Robots-Tag':'noindex, nofollow, noarchive'
};

const NOINDEX_PREFIXES = ['/api/', '/admin', '/orders', '/preview-info', '/preview-mobile', '/media/', '/signin-with-chatgpt', '/signout-with-chatgpt', '/callback'];

export function isPrivateOrNoindexPath(path: string): boolean {
 return NOINDEX_PREFIXES.some(prefix => path === prefix || path.startsWith(prefix));
}

export function hardenResponse(request:Request, response:Response) {
 const headers=new Headers(response.headers);
 const path=new URL(request.url).pathname;
 for(const [key,value] of Object.entries(baseSecurityHeaders))if(!headers.has(key))headers.set(key,value);
 if((isPrivateOrNoindexPath(path)||response.status>=400)&&!headers.has('X-Robots-Tag'))headers.set('X-Robots-Tag','noindex, nofollow, noarchive');
 if(new URL(request.url).protocol==='http:')headers.set('Content-Security-Policy',headers.get('Content-Security-Policy')!.replace('; upgrade-insecure-requests',''));
 if(path.startsWith('/api/admin/'))headers.set('Cache-Control','no-store, private');
 else if(path.startsWith('/api/')||path.startsWith('/admin')||path.startsWith('/media/')||headers.get('content-type')?.includes('text/html'))headers.set('Cache-Control','private, no-store, max-age=0');
 return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}
