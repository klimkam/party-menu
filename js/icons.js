// Иконки: контурные SVG 24×24, собираются через DOM (без innerHTML).
const PATHS = {
  back: "M15 5l-7 7 7 7",
  close: "M6 6l12 12M18 6L6 18",
  plus: "M12 5v14M5 12h14",
  menu: "M12 3a9 9 0 100 18 9 9 0 000-18zm0 5a4 4 0 100 8 4 4 0 000-8z",
  guests: "M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M17 4.5a3.2 3.2 0 010 6.2M18.5 14.3c2 .7 3.5 2.6 3.5 5.7",
  cart: "M3 4h2.2l2 11h10.6l2-8H6.4M9 20a1 1 0 100-2 1 1 0 000 2zm8 0a1 1 0 100-2 1 1 0 000 2z",
  share: "M12 3v12M7.5 7.5L12 3l4.5 4.5M5 12v7a2 2 0 002 2h10a2 2 0 002-2v-7",
  copy: "M9 9h10v11H9zM5 15V4h10",
  mail: "M3 6h18v12H3zM3 7l9 7 9-7",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  edit: "M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4",
  logout: "M10 4H5v16h5M15 8l4 4-4 4M19 12H9",
  user: "M12 12a4 4 0 100-8 4 4 0 000 8zM4 20c0-4 3.6-6 8-6s8 2 8 6",
  print: "M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z",
  download: "M12 4v11M7.5 10.5L12 15l4.5-4.5M5 20h14",
  check: "M5 12.5l4.5 4.5L19 7",
  ban: "M12 3a9 9 0 100 18 9 9 0 000-18zM6 6l12 12",
  alert: "M12 4l9 16H3zM12 10v4M12 17v.5",
};

const NS = "http://www.w3.org/2000/svg";

/** icon("plus") → <svg> наследует цвет текста */
export function icon(name) {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(NS, "path");
  path.setAttribute("d", PATHS[name] || "");
  svg.appendChild(path);
  return svg;
}
