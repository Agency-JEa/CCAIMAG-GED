// Formats admis dans la GED et contrôle du vrai type d'un fichier par ses premiers octets.
// Fonctions pures (pas d'import "@/") : utilisées par le serveur, le navigateur et les tests.

export const FORMATS = {
  pdf: { mime: "application/pdf", label: "PDF", preview: "pdf" },
  jpg: { mime: "image/jpeg", label: "Image JPEG", preview: "image" },
  jpeg: { mime: "image/jpeg", label: "Image JPEG", preview: "image" },
  png: { mime: "image/png", label: "Image PNG", preview: "image" },
  webp: { mime: "image/webp", label: "Image WebP", preview: "image" },
  tif: { mime: "image/tiff", label: "Image TIFF (numérisation)" },
  tiff: { mime: "image/tiff", label: "Image TIFF (numérisation)" },
  doc: { mime: "application/msword", label: "Word (ancien format)" },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", label: "Word" },
  xls: { mime: "application/vnd.ms-excel", label: "Excel (ancien format)" },
  xlsx: { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", label: "Excel" },
  pptx: { mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", label: "PowerPoint" },
  odt: { mime: "application/vnd.oasis.opendocument.text", label: "Texte OpenDocument" },
  ods: { mime: "application/vnd.oasis.opendocument.spreadsheet", label: "Tableur OpenDocument" },
  txt: { mime: "text/plain", label: "Texte" },
  csv: { mime: "text/csv", label: "CSV" },
};

export const ALL_EXTENSIONS = Object.keys(FORMATS);
export const ACCEPT_ATTRIBUTE = ALL_EXTENSIONS.map((e) => `.${e}`).join(",");
export const BUCKET_MAX_MB = 50;

export function extensionOf(name) {
  const m = String(name ?? "").toLowerCase().match(/\.([a-z0-9]{2,5})$/);
  return m ? m[1] : "";
}

/** Format admis pour ce type de document (allowed : liste du type, ou null = tous). */
export function formatFor(name, allowed = null) {
  const ext = extensionOf(name);
  if (!FORMATS[ext]) return null;
  if (allowed && !allowed.includes(ext)) return null;
  return { ext: ext === "jpeg" ? "jpg" : ext === "tiff" ? "tif" : ext, ...FORMATS[ext] };
}

const startsWith = (b, bytes, offset = 0) => bytes.every((v, i) => b[offset + i] === v);
const ascii = (b, from, to) => String.fromCharCode(...b.slice(from, to));

/**
 * Le contenu correspond-il à l'extension ? Contrôle des premiers octets (signature), pas du nom.
 * head : Uint8Array des 4 premiers Ko au moins.
 */
export function contentMatches(ext, head) {
  const b = head instanceof Uint8Array ? head : new Uint8Array(head);
  const zip = startsWith(b, [0x50, 0x4b, 0x03, 0x04]);
  const ole = startsWith(b, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  switch (ext) {
    case "pdf":
      return ascii(b, 0, 1024).includes("%PDF-");
    case "jpg":
    case "jpeg":
      return startsWith(b, [0xff, 0xd8, 0xff]);
    case "png":
      return startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case "webp":
      return ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP";
    case "tif":
    case "tiff":
      return startsWith(b, [0x49, 0x49, 0x2a, 0x00]) || startsWith(b, [0x4d, 0x4d, 0x00, 0x2a]);
    case "doc":
    case "xls":
      return ole;
    case "docx":
      return zip && ascii(b, 0, b.length).includes("word/");
    case "xlsx":
      return zip && ascii(b, 0, b.length).includes("xl/");
    case "pptx":
      return zip && ascii(b, 0, b.length).includes("ppt/");
    case "odt":
      return zip && ascii(b, 30, 90).includes("application/vnd.oasis.opendocument.text");
    case "ods":
      return zip && ascii(b, 30, 90).includes("application/vnd.oasis.opendocument.spreadsheet");
    case "txt":
    case "csv":
      return !b.includes(0) && !zip && !ole && !ascii(b, 0, 5).startsWith("%PDF");
    default:
      return false;
  }
}

/** Taille lisible : « 1,2 Mo ». */
export function formatSize(bytes) {
  if (bytes == null) return "";
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / 1024 / 1024).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Mo`;
}
