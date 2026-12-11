// @ts-check
/** Small DOM helpers. Lookups fail loudly so a renamed id shows up at once instead of as a silent no-op. */

/**
 * @param {string} id
 * @returns {HTMLElement}
 * @throws {Error} If no element has that id.
 */
export function getElement(id) {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing element #${id}`);
  return element;
}

/**
 * @template {abstract new (...args: any) => Element} T
 * @param {string} id
 * @param {T} type
 * @returns {InstanceType<T>}
 * @throws {TypeError} If the element is not of that type.
 */
function getTypedElement(id, type) {
  const element = getElement(id);
  if (!(element instanceof type)) throw new TypeError(`#${id} is not a ${type.name}`);
  return /** @type {InstanceType<T>} */ (element);
}

/** @param {string} id */
export const getInput = (id) => getTypedElement(id, HTMLInputElement);

/** @param {string} id */
export const getSelect = (id) => getTypedElement(id, HTMLSelectElement);

/** @param {string} id */
export const getButton = (id) => getTypedElement(id, HTMLButtonElement);

/** @param {string} id */
export const getTextArea = (id) => getTypedElement(id, HTMLTextAreaElement);

/** @param {string} id */
export const getForm = (id) => getTypedElement(id, HTMLFormElement);

/** @param {string} id */
export const getDialog = (id) => getTypedElement(id, HTMLDialogElement);

/** @param {string} id */
export const getImage = (id) => getTypedElement(id, HTMLImageElement);

/**
 * @typedef {object} ElementOptions
 * @property {string} [className]
 * @property {string} [text]
 * @property {Record<string, string>} [attributes]
 */

/**
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tagName
 * @param {ElementOptions} [options]
 * @param {(Node | string)[]} [children]
 * @returns {HTMLElementTagNameMap[K]}
 */
export function createElement(tagName, options = {}, children = []) {
  const element = document.createElement(tagName);
  if (options.className) element.className = options.className;
  if (options.text !== undefined) element.textContent = options.text;
  for (const [name, value] of Object.entries(options.attributes ?? {})) element.setAttribute(name, value);
  element.append(...children);
  return element;
}

/**
 * @param {HTMLSelectElement} select
 * @param {ReadonlyArray<{ value: string, label: string }>} options
 * @returns {void} Keeps the current choice if it's still offered, otherwise picks the first.
 */
export function setSelectOptions(select, options) {
  const previous = select.value;
  select.replaceChildren(...options.map(({ value, label }) => createElement('option', { text: label, attributes: { value } })));
  select.value = options.some((option) => option.value === previous) ? previous : (options[0]?.value ?? '');
}
