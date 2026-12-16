// Appliqué avant le premier affichage (script en tête de page) : pas d'éclair blanc en mode sombre.
// Choix enregistré dans le navigateur : "light", "dark" ou "system" (par défaut, suit l'appareil).
export const THEME_STORAGE_KEY = "ccaimag-theme";

export const themeInitScript = `(function(){try{
var k=${JSON.stringify(THEME_STORAGE_KEY)},c=localStorage.getItem(k)||"system",m=window.matchMedia("(prefers-color-scheme: dark)");
function a(){var p=localStorage.getItem(k)||"system";document.documentElement.classList.toggle("dark",p==="dark"||(p==="system"&&m.matches));}
a();m.addEventListener("change",a);window.addEventListener("storage",function(e){if(e.key===k)a();});
}catch(e){}})();`;
