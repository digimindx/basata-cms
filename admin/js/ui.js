// Small shared interface pieces built with React.createElement (no JSX, so no build step).
import { t } from './i18n.js';

export const h = React.createElement;
export const { useState, useEffect, useRef, useCallback } = React;

/**
 * A labeled form field wrapper.
 * @param {{label:string, hint?:string, children:any}} p Props.
 * @returns {object} React element.
 */
export function Field({ label, hint, children }) {
  return h('label', { className: 'field' }, h('span', { className: 'label' }, label), children, hint && h('small', null, hint));
}

/**
 * A text input bound to a value.
 * @param {{label:string, value:string, onChange:(v:string)=>void, type?:string, hint?:string, multiline?:boolean, rows?:number, dir?:string}} p Props.
 * @returns {object} React element.
 */
export function Input({ label, value, onChange, type = 'text', hint, multiline, rows = 3, ...rest }) {
  const el = multiline
    ? h('textarea', { value: value ?? '', rows, onChange: (e) => onChange(e.target.value), ...rest })
    : h('input', { type, value: value ?? '', onChange: (e) => onChange(e.target.value), ...rest });
  return label ? h(Field, { label, hint }, el) : el;
}

/**
 * A checkbox with a label.
 * @param {{label:string, checked:boolean, onChange:(v:boolean)=>void}} p Props.
 * @returns {object} React element.
 */
export function Check({ label, checked, onChange }) {
  return h('label', { className: 'check' }, h('input', { type: 'checkbox', checked: !!checked, onChange: (e) => onChange(e.target.checked) }), ' ', label);
}

/**
 * A button. Variants: primary, danger, ghost.
 * @param {{variant?:string, children:any}} p Props plus normal button props.
 * @returns {object} React element.
 */
export function Button({ variant = 'default', children, ...rest }) {
  return h('button', { type: 'button', className: 'btn ' + variant, ...rest }, children);
}

/**
 * A modal dialog over the page.
 * @param {{title:string, onClose:()=>void, children:any}} p Props.
 * @returns {object} React element.
 */
export function Modal({ title, onClose, children }) {
  return h('div', { className: 'modal-back', onClick: (e) => e.target === e.currentTarget && onClose() },
    h('div', { className: 'modal', role: 'dialog', 'aria-label': title },
      h('div', { className: 'modal-head' }, h('strong', null, title), h(Button, { variant: 'ghost', onClick: onClose }, '✕')), h('div', { className: 'modal-body' }, children)));
}

/**
 * Shows a short message at the bottom (success or error) and hides it after a few seconds.
 * @param {{msg:{text:string,error?:boolean}|null}} p Props.
 * @returns {object|null} React element.
 */
export function Toast({ msg }) {
  return msg ? h('div', { className: 'toast' + (msg.error ? ' error' : ''), role: 'status' }, msg.text) : null;
}

/**
 * Hook: a toast state with a flash(text, error) function.
 * @returns {[object|null, (text:string, error?:boolean)=>void]} The message and the function that shows one.
 */
export function useToast() {
  const [msg, setMsg] = useState(null);
  const flash = useCallback((text, error = false) => {
    setMsg({ text, error });
    setTimeout(() => setMsg(null), 3000);
  }, []);
  return [msg, flash];
}

/**
 * Hook: load data from the API and reload on demand.
 * @param {()=>Promise<any>} loader Function that returns the data.
 * @param {any[]} deps When these change the data is loaded again.
 * @returns {{data:any, error:string|null, reload:()=>void, loading:boolean}} The state.
 */
export function useLoad(loader, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    setState((s) => ({ ...s, loading: true }));
    loader().then((data) => live && setState({ data, error: null, loading: false }), (e) => live && setState({ data: null, error: e.message, loading: false }));
    return () => { live = false; };
  }, [...deps, tick]);
  return { ...state, reload: () => setTick((x) => x + 1) };
}

/**
 * Format an ISO date for the interface.
 * @param {string|null} iso ISO date string.
 * @returns {string} Local date and time text.
 */
export function fmtDate(iso) {
  return iso ? new Date(iso).toLocaleString(document.documentElement.lang === 'ar' ? 'ar-EG' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '';
}

/**
 * Convert an ISO date to the value format of a datetime-local input.
 * @param {string|null} iso ISO date string.
 * @returns {string} Local "YYYY-MM-DDTHH:mm" text, or empty.
 */
export function toLocalInput(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  /** Pad a number to two digits. */
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/**
 * Status badge for a post.
 * @param {{status:string}} p Props.
 * @returns {object} React element.
 */
export function Badge({ status }) {
  return h('span', { className: 'badge ' + status }, t(status));
}
