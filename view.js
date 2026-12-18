'use strict';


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

class HeaderView {
  constructor() {
    this._info = $('#user-info');
  }

  render(user, isAdmin) {
    this._info.textContent = user
      ? `Вы вошли как: ${user}${isAdmin ? ' (администратор)' : ''}`
      : 'Вы не авторизованы (гость). Чтобы бронировать, войдите в систему.';

    const access = { user: Boolean(user), guest: !user, admin: isAdmin, notadmin: !isAdmin };
    document.querySelectorAll('[data-requires]').forEach(node => {
      setVisible(node, access[node.dataset.requires]);
    });
  }
}

class HomeView {
  constructor() {
    this._greeting = $('#home-greeting');
    this._title = $('#home-upcoming-title');
    this._list = $('#home-upcoming');
  }

  render(user, upcoming) {
    this._greeting.textContent = user ? `Здравствуйте, ${user}!` : 'Здравствуйте, гость!';
    setVisible(this._title, Boolean(user));
    if (!user) { this._list.replaceChildren(); return; }

    this._title.textContent = 'Ваши ближайшие брони:';
    const items = upcoming.length
      ? upcoming.map(b => el('li', {
          text: `${b.game}, ${b.hall} — ${fmtDateTime(b.startAt)}, ${b.people} чел.`
        }))
      : [el('li', { text: 'Ближайших броней нет.' })];
    this._list.replaceChildren(...items);
  }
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

class FreeSlotsView {
  constructor() {
    this._list = $('#slots-list');
    this._more = $('#slots-more');
    this._game = $('#slot-game');
    this._hall = $('#slot-hall');
    this._date = $('#slot-date');
    this._sort = $('#slot-sort');
  }

  fillOptions() {
    fillSelect(this._game, GAMES, 'Любой');
    fillSelect(this._hall, HALLS.map(h => h.address), 'Любой');
  }

  setFilter({ game, hall, date, sortBy }) {
    this._game.value = game || '';
    this._hall.value = hall || '';
    this._date.value = date ? toInputDate(date) : '';
    this._sort.value = sortBy || 'time';
  }

  readFilter() {
    return {
      game: this._game.value,
      hall: this._hall.value,
      date: this._date.value ? new Date(`${this._date.value}T00:00:00`) : undefined,
      sortBy: this._sort.value
    };
  }

  render(slots, hasMore) {
    const items = slots.length
      ? slots.map(s => this._createItem(s))
      : [el('li', { class: 'empty', text: 'Свободного времени на выбранную дату не найдено.' })];
    this._list.replaceChildren(...items);
    setVisible(this._more, hasMore);
  }

  _createItem(s) {
    const end = new Date(s.startAt.getTime() + SLOT_MS);
    const unit = s.game === 'Боулинг' ? 'дорожек' : 'столов';
    return el('li', {}, [
      el('p', {}, [
        `${s.game}, ${s.hall} — ${fmtDate(s.startAt)}, ${fmtTime(s.startAt)}–${fmtTime(end)}, ` +
        `свободно ${unit}: ${s.free} из ${s.capacity} `,
        el('a', {
          href: '#booking', 'data-action': 'book',
          'data-hall': s.hall, 'data-game': s.game, 'data-start': String(s.startAt.getTime()),
          text: 'Забронировать'
        })
      ])
    ]);
  }
}

class BookingFormView {
  constructor() {
    this._form = $('#booking-form');
    this._title = $('#t-booking');
    this._submit = $('#booking-submit');
    this._editId = null;
  }

  _field(name) { return this._form.elements.namedItem(name); }

  get editId() { return this._editId; }

  fillOptions() {
    fillSelect(this._field('game'), GAMES);
    fillSelect(this._field('hall'), HALLS.map(h => h.address));
  }

  reset() {
    this._form.reset();
    this._editId = null;
    this._title.textContent = 'Новая бронь';
    this._submit.textContent = 'Забронировать';
  }


  fill(b) {
    this.reset();
    this._editId = b.id;
    this._title.textContent = 'Изменение брони';
    this._submit.textContent = 'Сохранить';
    this._field('game').value = b.game;
    this._field('hall').value = b.hall;
    this._field('date').value = toInputDate(b.startAt);
    this._field('time').value = toInputTime(b.startAt);
    this._field('people').value = b.people;
    this._field('description').value = b.description;
    this._field('table').checked = b.table;
    this._field('drinks').checked = b.drinks;
  }

 
  fillSlot({ game, hall, startAt }) {
    this._field('game').value = game;
    this._field('hall').value = hall;
    this._field('date').value = toInputDate(startAt);
    this._field('time').value = toInputTime(startAt);
  }

  
  read() {
    const data = {
      game: this._field('game').value,
      hall: this._field('hall').value,
      startAt: new Date(`${this._field('date').value}T${this._field('time').value}`),
      people: Number(this._field('people').value),
      table: this._field('table').checked,
      drinks: this._field('drinks').checked
    };
    const description = this._field('description').value.trim();
    if (description) data.description = description;
    return data;
  }
}


class CancelView {
  constructor() { this._text = $('#cancel-text'); }

  show(b) {
    this._text.textContent =
      `Отменить бронь «${b.game}, ${fmtDate(b.startAt)}, ${fmtTime(b.startAt)}»?`;
  }
}

class ErrorView {
  constructor() { this._text = $('#error-text'); }

  show(message) { this._text.textContent = message; }
}


class UserListView extends ListView {
  constructor() {
    super('#users-list', '#users-more', 'Пользователей не найдено.');
  }

  _createItem(u) {
    return el('li', { dataset: { id: u.id } }, [
      el('p', {}, [
        `${u.fullName}, ${u.phone}${u.isVip ? ', VIP' : ''} `,
        el('span', { class: 'actions' }, [
          el('a', { href: '#admin-users', 'data-action': 'edit-user', 'data-id': u.id, text: 'Изменить' }),
          ' ',
          el('a', { href: '#admin-users', 'data-action': 'delete-user', 'data-id': u.id, text: 'Удалить' })
        ])
      ])
    ]);
  }
}

class UserFormView {
  constructor() {
    this._form = $('#user-form');
    this._editId = null;
  }

  _field(name) { return this._form.elements.namedItem(name); }

  get editId() { return this._editId; }

  reset() { this._form.reset(); this._editId = null; }

  fill(u) {
    this.reset();
    this._editId = u.id;
    this._field('fullName').value = u.fullName;
    this._field('phone').value = u.phone;
    this._field('isVip').checked = u.isVip;
  }

  read() {
    return {
      fullName: this._field('fullName').value.trim(),
      phone: this._field('phone').value.trim(),
      isVip: this._field('isVip').checked
    };
  }
}

class AdminPhoneView {
  constructor() { this._form = $('#phone-booking-form'); }

  reset() { this._form.reset(); }

  _field(name) { return this._form.elements.namedItem(name); }

  fillOptions() {
    fillSelect(this._field('game'), GAMES);
    fillSelect(this._field('hall'), HALLS.map(h => h.address));
  }

  read() {
    return {
      phone: this._field('phone').value.trim(),
      game: this._field('game').value,
      hall: this._field('hall').value,
      startAt: new Date(`${this._field('date').value}T${this._field('time').value}`),
      people: Number(this._field('people').value)
    };
  }
}


class LoginView {
  constructor() { this._form = $('#login-form'); }

  read() { return this._form.elements.namedItem('phone').value.trim(); }

  reset() { this._form.reset(); }
}

class BookingFilterView {
  constructor() { this._form = $('#my-toolbar'); }

  read() {
    return {
      status: this._form.elements.namedItem('status').value,
      sortOrder: this._form.elements.namedItem('sortOrder').value
    };
  }
}
