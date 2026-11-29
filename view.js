'use strict';


/*вспомогательные функции*/
const $ = (selector, root = document) => root.querySelector(selector);

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === 'text') node.textContent = value;
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else node.setAttribute(key, value);
  }
  node.append(...children);
  return node;
}

const pad2 = n => String(n).padStart(2, '0');
const fmtDate = d => `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()}`;
const fmtTime = d => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
const fmtDateTime = d => `${fmtDate(d)} ${fmtTime(d)}`;
const toInputDate = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const toInputTime = d => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;

function setVisible(node, visible) { node.style.display = visible ? '' : 'none'; }

function fillSelect(select, values, anyLabel) {
  const options = [];
  if (anyLabel) options.push(el('option', { value: '', text: anyLabel }));
  values.forEach(v => options.push(el('option', { value: v, text: v })));
  select.replaceChildren(...options);
}

class ListView {
  constructor(listSelector, moreSelector, emptyText) {
    this._list = $(listSelector);
    this._more = moreSelector ? $(moreSelector) : null;
    this._emptyText = emptyText;
  }

  _createItem() { throw new Error('_createItem не реализован'); }

  _items() { return [...this._list.querySelectorAll(':scope > li[data-id]')]; }

  _find(id) { return this._items().find(li => li.dataset.id === id) || null; }

  _clearEmpty() {
    const empty = this._list.querySelector(':scope > li.empty');
    if (empty) empty.remove();
  }

  _toggleEmpty() {
    if (this._items().length === 0) {
      if (!this._list.querySelector(':scope > li.empty')) {
        this._list.append(el('li', { class: 'empty', text: this._emptyText }));
      }
    } else {
      this._clearEmpty();
    }
  }

  has(id) { return this._find(id) !== null; }

  indexOf(id) { return this._items().findIndex(li => li.dataset.id === id); }

  
  render(objs) {
    this._list.replaceChildren(...objs.map(o => this._createItem(o)));
    this._toggleEmpty();
  }

  addItem(obj, index = this._items().length) {
    this._clearEmpty();
    const reference = this._items()[index] || null;
    this._list.insertBefore(this._createItem(obj), reference);
  }

  removeItem(id) {
    const li = this._find(id);
    if (!li) return false;
    li.remove();
    this._toggleEmpty();
    return true;
  }

  editItem(obj) {
    const li = this._find(obj.id);
    if (!li) return false;
    li.replaceWith(this._createItem(obj));
    return true;
  }

  retain(ids) {
    const keep = new Set(ids);
    this._items().forEach(li => { if (!keep.has(li.dataset.id)) li.remove(); });
    this._toggleEmpty();
  }

  setMoreVisible(visible) {
    if (this._more) setVisible(this._more, visible);
  }
}

/*экран "мои брони" */
class BookingListView extends ListView {
  constructor() {
    super('#my-bookings-list', '#my-more', 'Броней не найдено.');
    this._context = { user: null, isAdmin: false };
  }

  setContext(user, isAdmin) { this._context = { user, isAdmin }; }

  _canModify(b) {
    return b.status === 'active' && (this._context.isAdmin || b.author === this._context.user);
  }

  _createItem(b) {
    const li = el('li', { dataset: { id: b.id }, class: b.status === 'cancelled' ? 'cancelled' : '' });

    li.append(el('p', {}, [
      el('strong', { text: b.game }),
      `, ${b.hall} — ${fmtDateTime(b.startAt)}, ${b.people} чел.`
    ]));

    const details = [];
    if (this._context.isAdmin) details.push(`Клиент: ${b.author}`);
    if (b.description) details.push(b.description);
    if (b.table) details.push('столик');
    if (b.drinks) details.push('напитки');
    details.push(`статус: ${BOOKING_STATUSES[b.status]}`);
    li.append(el('p', { class: 'note', text: details.join(' · ') }));

    if (b.photoLink) {
      li.append(el('img', { src: b.photoLink, alt: b.game, width: '80' }));
    }

    if (this._canModify(b)) {
      li.append(el('p', { class: 'actions' }, [
        el('a', { href: '#booking', 'data-action': 'edit', 'data-id': b.id, text: 'Изменить' }),
        ' ',
        el('a', { href: '#cancel', 'data-action': 'cancel', 'data-id': b.id, text: 'Отменить' })
      ]));
    }
    return li;
  }
}

