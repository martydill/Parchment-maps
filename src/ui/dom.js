// Create an element with an optional class and text content.
export function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Setting even identical textContent replaces text nodes and dirties layout.
// Read the actual property so updates elsewhere cannot leave a stale cache.
export function updateElementProperty(element, property, value) {
  if (element[property] !== value) element[property] = value;
}

// Escape text for interpolation into an HTML template string.
export function escapeText(value) {
  return String(value).replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character],
  );
}
