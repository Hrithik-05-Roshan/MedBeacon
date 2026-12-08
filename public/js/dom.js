// @ts-check
/**
 * Safe, realm-independent DOM element lookup and creation helpers.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';
const ELEMENT_NODE_TYPE = 1;

/**
 * Checks whether a value is a DOM Element without relying on global HTMLElement/Element constructors.
 * @param {unknown} node
 * @returns {node is HTMLElement}
 */
export function isDomElement(node) {
  return (
    typeof node === 'object' &&
    node !== null &&
    'nodeType' in node &&
    /** @type {{ nodeType: unknown }} */ (node).nodeType === ELEMENT_NODE_TYPE
  );
}

/**
 * Finds an element by ID within doc, throwing a descriptive error if missing.
 * @param {Document} doc
 * @param {string} id
 * @returns {HTMLElement}
 */
export function byId(doc, id) {
  const elNode = doc.getElementById(id);
  if (!elNode) {
    throw new Error(`Expected element #${id} not found in document.`);
  }
  return elNode;
}

/**
 * Returns closest ancestor matching selector, or null.
 * @param {EventTarget | null} target
 * @param {string} selector
 * @returns {HTMLElement | null}
 */
export function closestOf(target, selector) {
  if (!isDomElement(target) || typeof target.closest !== 'function') {
    return null;
  }
  const hit = target.closest(selector);
  return isDomElement(hit) ? hit : null;
}

/**
 * Queries all matching HTMLElements inside root.
 * @param {ParentNode} root
 * @param {string} selector
 * @returns {HTMLElement[]}
 */
export function queryAll(root, selector) {
  return [...root.querySelectorAll(selector)].filter(isDomElement);
}

/**
 * Creates a DOM element with optional className, textContent, and attributes.
 * Never sets innerHTML or inline style attributes.
 * @param {Document} doc
 * @param {string} tag
 * @param {{ className?: string; text?: string; attrs?: Record<string, string> }} [opts]
 * @returns {HTMLElement}
 */
export function el(doc, tag, opts = {}) {
  const node = doc.createElement(tag);
  if (opts.className) {
    node.className = opts.className;
  }
  if (opts.text !== undefined) {
    node.textContent = opts.text;
  }
  if (opts.attrs) {
    for (const [k, v] of Object.entries(opts.attrs)) {
      if (k !== 'style' && !k.startsWith('on')) {
        node.setAttribute(k, v);
      }
    }
  }
  return node;
}

/**
 * Creates an SVG namespace element with safe geometric/presentation attributes.
 * @param {Document} doc
 * @param {string} tag
 * @param {Record<string, string>} [attrs]
 * @returns {SVGElement}
 */
export function svgEl(doc, tag, attrs = {}) {
  const node = doc.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k !== 'style' && !k.startsWith('on')) {
      node.setAttribute(k, v);
    }
  }
  return node;
}

/**
 * Clears all child nodes cleanly without touching innerHTML.
 * @param {Element} parent
 * @returns {void}
 */
export function clearNode(parent) {
  while (parent.firstChild) {
    parent.removeChild(parent.firstChild);
  }
}
