'use strict';
// Chạy trong <head>, trước khi vẽ, để mở app ban đêm không bị chớp trắng.
const THEME_KEY='otr105.theme',nightMode=matchMedia('(prefers-color-scheme:dark)');
function themeChoice(){try{return JSON.parse(localStorage.getItem(THEME_KEY))||'auto'}catch{return 'auto'}}
function applyTheme(){const t=themeChoice();document.documentElement.dataset.theme=t==='auto'?(nightMode.matches?'dark':'light'):t}
nightMode.addEventListener?.('change',applyTheme);
applyTheme();
