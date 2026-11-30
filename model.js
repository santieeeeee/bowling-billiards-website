'use strict';

/* ==========================================================================
   model.js — модель (M в MVC): коллекции данных и бизнес-правила.
   Лабораторная 6.a. Не зависит от DOM.
   ========================================================================== */

/* ---------- Валидаторы полей ---------- */
const _isStr = v => typeof v === 'string';
const _isNonEmpty = v => _isStr(v) && v.trim().length > 0;
const _isDate = v => v instanceof Date && !Number.isNaN(v.getTime());
const _isBool = v => typeof v === 'boolean';
const _digits = s => String(s).replace(/\D/g, '');

const PHONE_RE = /^\+375 (25|29|33|44) \d{3}-\d{2}-\d{2}$/;
const PHOTO_RE = /^(https?:\/\/\S+|[\w\-./]+\.(jpe?g|png|gif|webp|svg))$/i;

// общие поля структуры ObjInf
const _commonValidators = {
  id:          _isNonEmpty,
  description: v => _isNonEmpty(v) && v.length < 200,
  createdAt:   _isDate,
  author:      _isNonEmpty,
  photoLink:   v => _isStr(v) && PHOTO_RE.test(v)
};

/* ---------- Схемы коллекций ---------- */
const BOOKING_SCHEMA = {
  optional: ['photoLink'],                       // необязательные поля
  readonly: ['id', 'author', 'createdAt'],       // нельзя менять через editObj
  textFields: ['description', 'photoLink'],      // фильтр «содержит» (без учёта регистра)
  labels: {
    id: 'id', description: 'Комментарий', createdAt: 'Дата создания', author: 'Автор',
    photoLink: 'Ссылка на фото', game: 'Вид игры', hall: 'Зал', startAt: 'Дата и время игры',
    people: 'Количество человек', table: 'Столик', drinks: 'Напитки', status: 'Статус'
  },
  validators: {
    ..._commonValidators,
    game:   v => GAMES.includes(v),
    hall:   v => HALLS.some(h => h.address === v),
    startAt: _isDate,
    people: v => Number.isInteger(v) && v >= 1 && v <= MAX_PEOPLE,
    table:  _isBool,
    drinks: _isBool,
    status: v => Object.keys(BOOKING_STATUSES).includes(v)
  }
};

const USER_SCHEMA = {
  optional: ['photoLink'],
  readonly: ['id', 'author', 'createdAt'],
  textFields: ['description', 'photoLink', 'fullName', 'phone'],
  labels: {
    id: 'id', description: 'Описание', createdAt: 'Дата регистрации', author: 'Кто добавил',
    photoLink: 'Ссылка на фото', fullName: 'ФИО', phone: 'Телефон', isVip: 'VIP-статус'
  },
  validators: {
    ..._commonValidators,
    fullName: v => _isNonEmpty(v) && v.length <= 100 &&
                   /^[A-Za-zА-Яа-яЁё\-' ]+$/.test(v) && v.trim().split(/\s+/).length >= 2,
    phone:    v => _isStr(v) && PHONE_RE.test(v),
    isVip:    _isBool
  }
};

/* ==========================================================================
   Collection — общая логика коллекции: фильтрация, сортировка, пагинация,
   валидация, add / edit / remove. Подклассы задают схему и бизнес-правила.
   ========================================================================== */
class Collection {
  /** @param {Array<Object>} objs — начальные данные */
  constructor(objs = []) {
    this._objs = [];
    this._lastError = '';
    this._load(objs);
  }

  /* ----- служебное (private) ----- */
  get _schema() { throw new Error('Схема коллекции не задана'); }
  get _fields() { return Object.keys(this._schema.validators); }

  _load(objs) { this.addAll(objs); }

  _fail(message) { this._lastError = message; return false; }

  _label(field) { return this._schema.labels[field] || field; }

  _clone(obj) {
    const copy = {};
    for (const [key, value] of Object.entries(obj)) {
      copy[key] = value instanceof Date ? new Date(value.getTime()) : value;
    }
    return copy;
  }

  _findIndex(id) { return this._objs.findIndex(o => o.id === id); }

  _isPlainObject(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }

  /** Бизнес-правила подкласса. candidate — новое состояние, current — старое (null при добавлении). */
  _checkRules(candidate, current) { return true; } // eslint-disable-line no-unused-vars

  _toNumber(v) { return v instanceof Date ? v.getTime() : Number(v); }

  _toDate(v) { return v instanceof Date ? v : new Date(v); }

  _compare(a, b, field) {
    const x = a[field];
    const y = b[field];
    if (x === undefined && y === undefined) return 0;
    if (x === undefined) return 1;   // пустые значения — в конец
    if (y === undefined) return -1;
    if (x instanceof Date) return x - y;
    if (typeof x === 'number') return x - y;
    if (typeof x === 'boolean') return Number(x) - Number(y);
    return String(x).localeCompare(String(y), 'ru', { numeric: true });
  }

  _matches(obj, filters) {
    for (const [key, val] of Object.entries(filters)) {
      if (val === undefined || val === null || val === '') continue;

      // диапазоны: createdAtFrom / createdAtTo / startAtFrom / peopleTo ...
      const range = /^(.+)(From|To)$/.exec(key);
      if (range && this._fields.includes(range[1])) {
        const current = this._toNumber(obj[range[1]]);
        const limit = this._toNumber(val);
        if (Number.isNaN(current) || Number.isNaN(limit)) return false;
        if (range[2] === 'From' ? current < limit : current > limit) return false;
        continue;
      }

      if (!this._fields.includes(key)) {
        console.warn(`Неизвестное поле фильтра «${key}» проигнорировано`);
        continue;
      }

      const current = obj[key];
      if (current === undefined) return false;

      if (current instanceof Date) {            // совпадение по календарному дню
        const day = this._toDate(val);
        if (Number.isNaN(day.getTime()) || current.toDateString() !== day.toDateString()) return false;
      } else if (typeof current === 'string') {
        if (this._schema.textFields.includes(key)) {
          if (!current.toLowerCase().includes(String(val).toLowerCase())) return false;
        } else if (current !== String(val)) {
          return false;
        }
      } else if (typeof current === 'number') {
        if (current !== Number(val)) return false;
      } else if (typeof current === 'boolean') {
        if (current !== Boolean(val)) return false;
      }
    }
    return true;
  }

  /** Фильтр + сортировка. Возвращает массив внутренних объектов или null при ошибке параметров. */
  _select(filterConfig) {
    if (!this._isPlainObject(filterConfig)) {
      this._fail('filterConfig должен быть объектом.');
      return null;
    }
    const { sortBy = 'createdAt', sortOrder = 'asc', ...filters } = filterConfig;
    if (!this._fields.includes(sortBy)) {
      this._fail(`Сортировка по полю «${sortBy}» невозможна.`);
      return null;
    }
    if (sortOrder !== 'asc' && sortOrder !== 'desc') {
      this._fail('sortOrder должен быть "asc" или "desc".');
      return null;
    }
    const dir = sortOrder === 'desc' ? -1 : 1;
    return this._objs
      .filter(o => this._matches(o, filters))
      .sort((a, b) =>
        dir * this._compare(a, b, sortBy) || this._compare(a, b, 'id') // при равенстве — по id
      );
  }

  /* ----- публичный интерфейс ----- */
  get lastError() { return this._lastError; }

  get size() { return this._objs.length; }

  /**
   * Получить страницу объектов с фильтрацией и сортировкой.
   * По умолчанию — сортировка по дате создания (createdAt), по возрастанию.
   * filterConfig: любые поля структуры (author, game, hall, status, people, table, ...),
   *   диапазоны <поле>From / <поле>To, а также sortBy и sortOrder ('asc' | 'desc').
   */
  getObjs(skip = 0, top = 10, filterConfig = {}) {
    if (!Number.isInteger(skip) || skip < 0) {
      console.warn('skip должен быть целым числом >= 0');
      this._fail('skip должен быть целым числом >= 0.');
      return [];
    }
    if (!Number.isInteger(top) || top < 0) {
      console.warn('top должен быть целым числом >= 0');
      this._fail('top должен быть целым числом >= 0.');
      return [];
    }
    const selected = this._select(filterConfig);
    if (!selected) { console.warn(this._lastError); return []; }
    return selected.slice(skip, skip + top).map(o => this._clone(o));
  }

  /** Сколько объектов подходит под фильтр (нужно для «Загрузить ещё»). */
  count(filterConfig = {}) {
    const selected = this._select(filterConfig);
    return selected ? selected.length : 0;
  }

  getObj(id) {
    if (typeof id !== 'string') return null;
    const i = this._findIndex(id);
    return i === -1 ? null : this._clone(this._objs[i]);
  }

  /** Проверка структуры и формата объекта (обязательные поля + необязательные, если заданы). */
  validateObj(obj) {
    if (!this._isPlainObject(obj)) return this._fail('Передан не объект.');
    const { validators, optional } = this._schema;
    for (const [field, isValid] of Object.entries(validators)) {
      const value = obj[field];
      if (optional.includes(field) && value === undefined) continue;
      if (!isValid(value)) {
        return this._fail(`Поле «${this._label(field)}» отсутствует или заполнено неверно.`);
      }
    }
    return true;
  }

  addObj(obj) {
    if (!this.validateObj(obj)) return false;
    if (this._findIndex(obj.id) !== -1) return this._fail(`Объект с id=${obj.id} уже существует.`);
    if (!this._checkRules(obj, null)) return false;
    this._objs.push(this._clone(obj));
    return true;
  }

  /**
   * Изменить объект. patch содержит только изменяемые поля.
   * Нельзя менять id, author, createdAt.
   * Для необязательного поля null или '' означает «удалить поле».
   */
  editObj(id, patch) {
    if (typeof id !== 'string') return this._fail('id должен быть строкой.');
    const index = this._findIndex(id);
    if (index === -1) return this._fail(`Объект с id=${id} не найден.`);
    if (!this._isPlainObject(patch)) return this._fail('Изменения должны быть объектом.');

    const keys = Object.keys(patch);
    if (keys.length === 0) return this._fail('Не указаны изменяемые поля.');

    const { validators, optional, readonly } = this._schema;
    const candidate = this._clone(this._objs[index]);

    for (const key of keys) {
      if (!this._fields.includes(key)) return this._fail(`Неизвестное поле «${key}».`);
      if (readonly.includes(key)) return this._fail(`Поле «${this._label(key)}» изменять нельзя.`);
      const value = patch[key];
      if (optional.includes(key) && (value === null || value === '')) {
        delete candidate[key];
        continue;
      }
      if (!validators[key](value)) {
        return this._fail(`Поле «${this._label(key)}» заполнено неверно.`);
      }
      candidate[key] = value instanceof Date ? new Date(value.getTime()) : value;
    }

    if (!this._checkRules(candidate, this._objs[index])) return false;
    this._objs[index] = candidate;
    return true;
  }

  removeObj(id) {
    if (typeof id !== 'string') return this._fail('id должен быть строкой.');
    const index = this._findIndex(id);
    if (index === -1) return this._fail(`Объект с id=${id} не найден.`);
    this._objs.splice(index, 1);
    return true;
  }

  /**
   * Добавить все объекты массива. Возвращает массив ОТКЛОНЁННЫХ объектов
   * (пустой массив — значит добавлено всё).
   */
  addAll(objs) {
    if (!Array.isArray(objs)) { this._fail('addAll ожидает массив.'); return []; }
    const rejected = [];
    for (const obj of objs) {
      if (!this.addObj(obj)) rejected.push(obj);
    }
    return rejected;
  }

  clear() { this._objs = []; }

  /** Следующий свободный числовой id (строкой). */
  generateId() {
    const nums = this._objs.map(o => Number(o.id)).filter(Number.isFinite);
    return String((nums.length ? Math.max(...nums) : 0) + 1);
  }
}

/* ==========================================================================
   BookingCollection — бронирования
   ========================================================================== */
class BookingCollection extends Collection {
  get _schema() { return BOOKING_SCHEMA; }

  // начальные данные загружаем без правила «не ранее чем через час»
  _load(objs) {
    this._enforceLeadTime = false;
    this.addAll(objs);
    this._enforceLeadTime = true;
  }

  /** Сколько активных броней пересекается со слотом в этом зале на эту игру. */
  _slotCount(hall, game, startAt, ignoreId) {
    return this._objs.filter(o =>
      o.status === 'active' &&
      o.id !== ignoreId &&
      o.hall === hall &&
      o.game === game &&
      Math.abs(o.startAt - startAt) < SLOT_MS
    ).length;
  }

  /** Есть ли свободная дорожка/стол на это время. */
  isSlotFree(hall, game, startAt, ignoreId = null) {
    const h = HALLS.find(x => x.address === hall);
    if (!h || !h.capacity[game] || !_isDate(startAt)) return false;
    return this._slotCount(hall, game, startAt, ignoreId) < h.capacity[game];
  }

  _checkRules(candidate, current) {
    const timeChanged = !current || candidate.startAt.getTime() !== current.startAt.getTime();

    if (this._enforceLeadTime !== false && timeChanged &&
        candidate.startAt.getTime() < Date.now() + LEAD_TIME_MS) {
      return this._fail('Бронировать можно только на время не ранее чем через 1 час от текущего.');
    }

    if (candidate.status === 'active') {
      const slotChanged = !current || timeChanged || current.status !== 'active' ||
                          candidate.hall !== current.hall || candidate.game !== current.game;
      if (slotChanged && !this.isSlotFree(candidate.hall, candidate.game, candidate.startAt, candidate.id)) {
        return this._fail('Выбранное время уже занято. Выберите другое время.');
      }
    }
    return true;
  }

  /**
   * Свободные слоты на день.
   * @param {{game?: string, hall?: string, date?: Date|string, sortBy?: 'time'|'hall'}} options
   * @returns {Array<{hall, game, startAt: Date, free: number, capacity: number}>}
   */
  getFreeSlots({ game = '', hall = '', date = new Date(), sortBy = 'time' } = {}) {
    const day = this._toDate(date);
    if (Number.isNaN(day.getTime())) { this._fail('Некорректная дата.'); return []; }

    const earliest = Date.now() + LEAD_TIME_MS;
    const result = [];

    for (const h of HALLS) {
      if (hall && h.address !== hall) continue;
      for (const g of GAMES) {
        if (game && g !== game) continue;
        for (let hour = WORK_HOURS.from; hour <= WORK_HOURS.to; hour++) {
          const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, 0, 0);
          if (start.getTime() < earliest) continue;
          const free = h.capacity[g] - this._slotCount(h.address, g, start, null);
          if (free > 0) {
            result.push({ hall: h.address, game: g, startAt: start, free, capacity: h.capacity[g] });
          }
        }
      }
    }

    const byHall = (a, b) => a.hall.localeCompare(b.hall, 'ru');
    const byGame = (a, b) => a.game.localeCompare(b.game, 'ru');
    const byTime = (a, b) => a.startAt - b.startAt;
    result.sort(sortBy === 'hall'
      ? (a, b) => byHall(a, b) || byTime(a, b) || byGame(a, b)
      : (a, b) => byTime(a, b) || byHall(a, b) || byGame(a, b));
    return result;
  }
}

/* ==========================================================================
   UserCollection — пользователи (страница «Администрирование: пользователи»)
   ========================================================================== */
class UserCollection extends Collection {
  get _schema() { return USER_SCHEMA; }

  _checkRules(candidate) {
    const duplicate = this._objs.some(u =>
      u.id !== candidate.id && _digits(u.phone) === _digits(candidate.phone));
    if (duplicate) return this._fail('Пользователь с таким телефоном уже зарегистрирован.');
    return true;
  }

  /** Найти пользователя по телефону (формат не важен: +375 33 ..., 37533... ). */
  findByPhone(phone) {
    const d = _digits(phone);
    if (!d) return null;
    const user = this._objs.find(u => _digits(u.phone) === d);
    return user ? this._clone(user) : null;
  }
}
