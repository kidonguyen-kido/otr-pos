'use strict';
// Tăng VERSION mỗi lần đổi file giao diện để máy đã cài nhận bản mới.
const VERSION='otr-1.1.0-r3';
const FILES=['./','app.css','app.js','theme.js','fonts/heading.woff2','config.js','manifest.webmanifest','icons/logo.svg','icons/receipt-logo.png','icons/icon-192.png','icons/icon-512.png','icons/apple-touch-icon.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(VERSION).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'}))))));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('otr-')&&k!==VERSION).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('message',e=>{if(e.data==='update')self.skipWaiting()});
self.addEventListener('fetch',e=>{
  const url=new URL(e.request.url);
  // Dữ liệu bán hàng luôn đi thẳng tới máy chủ, không bao giờ lưu ở đây.
  if(e.request.method!=='GET'||url.origin!==location.origin)return;
  const key=e.request.mode==='navigate'?'./':e.request;
  e.respondWith(caches.open(VERSION).then(c=>c.match(key,{ignoreSearch:true})).then(hit=>hit||fetch(e.request)));
});
