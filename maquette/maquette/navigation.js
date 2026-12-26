// Page affichée et changement de page. L'écran ne change qu'une fois la page suivante prête.
let etatPage = { pathname: "/", search: "", params: {}, contenu: null };
const abonnes = new Set();
let composer = null;
let tour = 0;
let enCours = null;

export const courant = () => etatPage;
export function ecouter(callback) {
  abonnes.add(callback);
  return () => abonnes.delete(callback);
}

/** Donne la fonction qui compose une page à partir de son adresse. */
export function brancher(fn) {
  composer = fn;
}

/** Ouvre une adresse. Sans adresse : relit la page affichée, ou celle qui est en train de s'ouvrir. */
export async function charge(href, options = {}) {
  if (!href && enCours) [href, options] = enCours;
  href ??= etatPage.pathname + etatPage.search;
  const { replace = true, scroll = false } = options;
  enCours = [href, options];
  const mine = ++tour;
  let target = href;
  for (let i = 0; i < 10; i++) {
    const url = new URL(target, window.location.href);
    try {
      const page = await composer(url);
      if (mine !== tour) return;
      const address = url.pathname + url.search + url.hash;
      if (address !== window.location.pathname + window.location.search + window.location.hash) window.history[replace ? "replaceState" : "pushState"](null, "", address);
      etatPage = { pathname: url.pathname, search: url.search, ...page };
      abonnes.forEach((f) => f());
      enCours = null;
      if (page.titre) document.title = page.titre;
      if (scroll) window.scrollTo(0, 0);
      return;
    } catch (e) {
      if (!e.vers) {
        if (mine === tour) enCours = null;
        throw e;
      }
      target = e.vers;
    }
  }
}

export function naviguer(href, { replace = false, scroll = true } = {}) {
  if (!href.startsWith("/") && !href.startsWith("?")) {
    window.location.href = href;
    return Promise.resolve();
  }
  return charge(href, { replace, scroll });
}
