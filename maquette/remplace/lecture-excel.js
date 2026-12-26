import readWorkbook from "read-excel-file/browser";

export default function lire(bytes, options) {
  return readWorkbook(new Blob([bytes]), options);
}
