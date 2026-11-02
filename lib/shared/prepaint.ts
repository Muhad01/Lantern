// Kept outside lib/client so the server layout can inline it as a plain string.
/**
 * Inline script for app/layout.tsx: restores theme (light / dark / system), sidebar, dot grid
 * and accessibility preferences before first paint, so nothing flickers.
 */
export const PREPAINT_SCRIPT = `(function(){try{var d=document.documentElement,s=localStorage,t=s.getItem("lantern-theme");if(t==="system")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";d.dataset.theme=t==="dark"?"dark":"light";if(s.getItem("lantern-sidebar")==="collapsed")d.dataset.sidebar="collapsed";if(s.getItem("lantern-dots")==="off")d.dataset.dots="off";var a=JSON.parse(s.getItem("lantern-a11y")||"{}");if(a.reducedMotion)d.dataset.motion="reduce";if(a.captionSize)d.dataset.captions=a.captionSize;if(a.highContrast)d.dataset.contrast="high";if(a.dyslexiaFont)d.dataset.font="dyslexia"}catch(e){}})();`;
