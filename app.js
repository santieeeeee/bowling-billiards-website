'use strict';

/* ==========================================================================
   app.js — связка модели и представления + глобальные функции (п. 3 задания 6.b).
   Обработчиков событий пока нет (это лабораторная 7): действия пользователя
   имитируются вызовами функций из консоли, например:
       addObj({ game: 'Боулинг', hall: 'ул. Бобруйская, 9', startAt: '2026-12-30T19:00', people: 4 })
       editObj('1', { description: 'Новое описание' })
       removeObj('2')
   ========================================================================== */

/* ---------- Текущий пользователь (легко конфигурируется) ----------
   var user = null;  — гость (кнопки бронирования скрыты)
   Администратор определяется по списку ADMINS. После смены значения
   из консоли вызовите  refresh()  или используйте  setUser('ФИО'). */
var user = 'Старовойтов Илья Александрович';
const ADMINS = ['Марцинкевич Юстина Юрьевна'];

const app = (function () {
  const PAGE_SIZE = 5;

  /* ---------- Модель ---------- */
  const bookings = new BookingCollection(BOOKINGS);
  const users = new UserCollection(USERS);

  /* ---------- Представления ---------- */
  const headerView = new HeaderView();
  const homeView = new HomeView();
  const bookingListView = new BookingListView();
  const slotsView = new FreeSlotsView();
  const bookingFormView = new BookingFormView();
  const cancelView = new CancelView();
  const errorView = new ErrorView();
  const userListView = new UserListView();
  const userFormView = new UserFormView();
  const adminPhoneView = new AdminPhoneView();

  /* ---------- Состояние отображения ---------- */
  const state = {
    bookings: { status: '', sortOrder: 'asc', shown: PAGE_SIZE },
    slots: { game: '', hall: '', date: null, sortBy: 'time', shown: PAGE_SIZE },
    users: { shown: PAGE_SIZE }
  };

  /* ---------- Вспомогательные функции ---------- */
  const isAdmin = () => user !== null && user !== undefined && ADMINS.includes(user);
  const goto = hash => { location.hash = hash; };
  const toDate = v => (v instanceof Date ? v : new Date(v));

  /** Показать ошибку на экране «Ошибка» и в консоли. */
  function fail(message) {
    console.warn(message);
    errorView.show(message);
    goto('#error');
    return false;
  }

  const canModify = b => Boolean(user) && (isAdmin() || b.author === user);

  /** Приводит строковые даты в изменениях к Date. */
  function normalize(data) {
    const copy = { ...data };
    if (copy.startAt !== undefined) copy.startAt = toDate(copy.startAt);
    return copy;
  }

  /* ---------- Какие брони показывать на экране «Мои брони» ---------- */
  function bookingFilter() {
    const filter = { sortBy: 'startAt', sortOrder: state.bookings.sortOrder };
    if (!isAdmin()) filter.author = user;            // клиент видит только свои брони
    if (state.bookings.status) filter.status = state.bookings.status;
    return filter;
  }

  function bookingsPage() {
    if (!user) return { visible: [], total: 0 };
    const filter = bookingFilter();
    return {
      visible: bookings.getObjs(0, state.bookings.shown, filter),
      total: bookings.count(filter)
    };
  }

  /** Привести DOM-список к виду «первые N элементов модели». */
  function syncList(view, visible, total) {
    view.retain(visible.map(o => o.id));
    visible.forEach((o, i) => { if (!view.has(o.id)) view.addItem(o, i); });
    view.setMoreVisible(total > visible.length);
  }

  /** После правки: если позиция не изменилась — правим на месте, иначе удаляем (syncList вставит заново). */
  function refreshEdited(view, updated, visible) {
    const oldIndex = view.indexOf(updated.id);
    const newIndex = visible.findIndex(o => o.id === updated.id);
    if (oldIndex !== -1 && oldIndex === newIndex) view.editItem(updated);
    else view.removeItem(updated.id);
  }

  function syncBookings() {
    const { visible, total } = bookingsPage();
    syncList(bookingListView, visible, total);
  }

  function syncHome() {
    const upcoming = user
      ? bookings.getObjs(0, 3, {
          author: user, status: 'active', startAtFrom: new Date(), sortBy: 'startAt'
        })
      : [];
    homeView.render(user, upcoming);
  }

  function syncSlots() {
    const s = state.slots;
    const all = bookings.getFreeSlots({ game: s.game, hall: s.hall, date: s.date, sortBy: s.sortBy });
    slotsView.render(all.slice(0, s.shown), all.length > s.shown);
  }

  function syncUsers() {
    const visible = users.getObjs(0, state.users.shown, { sortBy: 'fullName' });
    syncList(userListView, visible, users.count());
  }

  /** Первая дата (сегодня … +13 дней), на которую есть свободные слоты. */
  function defaultSlotDate() {
    for (let i = 0; i < 14; i++) {
      const d = new Date();
      d.setDate(d.getDate() + i);
      d.setHours(0, 0, 0, 0);
      if (bookings.getFreeSlots({ date: d }).length) return d;
    }
    return new Date();
  }

  function renderAll() {
    headerView.render(user, isAdmin());
    bookingListView.setContext(user, isAdmin());
    const { visible, total } = bookingsPage();
    bookingListView.render(visible);
    bookingListView.setMoreVisible(total > visible.length);
    syncHome();
    syncSlots();
    const usersVisible = users.getObjs(0, state.users.shown, { sortBy: 'fullName' });
    userListView.render(usersVisible);
    userListView.setMoreVisible(users.count() > usersVisible.length);
  }

  /* ======================================================================
     Бронирования
     ====================================================================== */

  /** Общая логика добавления (используется и для брони по телефону). */
  function createBooking(data, author) {
    const obj = {
      description: 'Бронирование',
      table: false,
      drinks: false,
      ...normalize(data),
      id: bookings.generateId(),
      createdAt: new Date(),
      status: 'active',
      author
    };
    if (!bookings.addObj(obj)) return fail(bookings.lastError);
    syncBookings();
    syncHome();
    syncSlots();
    return true;
  }

  /**
   * Добавить бронь от имени текущего пользователя.
   * Обязательно: game, hall, startAt, people. Остальное заполняется автоматически.
   */
  function addObj(data = {}) {
    if (!user) return fail('Для бронирования необходимо войти в систему.');
    const ok = createBooking(data, user);
    if (ok) goto('#my-bookings');
    return ok;
  }

  /** Изменить бронь. Клиент — только свою, администратор — любую. */
  function editObj(id, patch) {
    const current = bookings.getObj(id);
    if (!current) return fail(`Бронь с id=${id} не найдена.`);
    if (!canModify(current)) return fail('Нельзя изменять чужую бронь.');
    if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
      return fail('Изменения должны быть объектом.');
    }
    if (!bookings.editObj(id, normalize(patch))) return fail(bookings.lastError);

    const updated = bookings.getObj(id);
    const { visible, total } = bookingsPage();
    refreshEdited(bookingListView, updated, visible);
    syncList(bookingListView, visible, total);
    syncHome();
    syncSlots();
    return true;
  }

  /** Отменить бронь (статус «Отменена», запись остаётся в истории). */
  function cancelObj(id) {
    const ok = editObj(id, { status: 'cancelled' });
    if (ok) goto('#my-bookings');
    return ok;
  }

  /** Полностью удалить бронь из списка. */
  function removeObj(id) {
    const current = bookings.getObj(id);
    if (!current) return fail(`Бронь с id=${id} не найдена.`);
    if (!canModify(current)) return fail('Нельзя удалять чужую бронь.');
    if (!bookings.removeObj(id)) return fail(bookings.lastError);

    bookingListView.removeItem(id);
    syncBookings();   // подтянет следующую бронь на освободившееся место страницы
    syncHome();
    syncSlots();
    return true;
  }

  /** «Загрузить ещё» на экране «Мои брони». */
  function loadMore() {
    state.bookings.shown += PAGE_SIZE;
    syncBookings();
  }

  /** Фильтр/сортировка списка «Мои брони»: setFilter({status: 'active', sortOrder: 'desc'}) */
  function setFilter({ status = state.bookings.status, sortOrder = state.bookings.sortOrder } = {}) {
    if (!['', 'all', 'active', 'cancelled'].includes(status)) return fail('Неизвестный статус фильтра.');
    if (!['asc', 'desc'].includes(sortOrder)) return fail('sortOrder должен быть "asc" или "desc".');
    state.bookings.status = status === 'all' ? '' : status;
    state.bookings.sortOrder = sortOrder;
    state.bookings.shown = PAGE_SIZE;
    const { visible, total } = bookingsPage();
    bookingListView.render(visible);
    bookingListView.setMoreVisible(total > visible.length);
    return true;
  }

  /** Открыть форму изменения брони (то, что делает ссылка «Изменить»). */
  function openEdit(id) {
    const current = bookings.getObj(id);
    if (!current) return fail(`Бронь с id=${id} не найдена.`);
    if (!canModify(current)) return fail('Нельзя изменять чужую бронь.');
    bookingFormView.fill(current);
    goto('#booking');
    return true;
  }

  /** Открыть экран подтверждения отмены (ссылка «Отменить»). */
  function openCancel(id) {
    const current = bookings.getObj(id);
    if (!current) return fail(`Бронь с id=${id} не найдена.`);
    if (!canModify(current)) return fail('Нельзя отменять чужую бронь.');
    cancelView.show(current);
    goto('#cancel');
    return true;
  }

  /* ======================================================================
     Свободное время
     ====================================================================== */

  /** showFreeSlots({game: 'Боулинг', hall: 'ул. Бобруйская, 9', date: '2026-12-05', sortBy: 'hall'}) */
  function showFreeSlots(options = {}) {
    const next = { ...state.slots, ...options, shown: PAGE_SIZE };
    next.date = options.date === undefined ? state.slots.date : (options.date ? toDate(options.date) : defaultSlotDate());
    if (!['time', 'hall'].includes(next.sortBy)) return fail('sortBy должен быть "time" или "hall".');
    Object.assign(state.slots, next);
    slotsView.setFilter(state.slots);
    syncSlots();
    return true;
  }

  function loadMoreSlots() {
    state.slots.shown += PAGE_SIZE;
    syncSlots();
  }

  /** «Забронировать» у свободного слота: открыть форму с подставленным слотом. */
  function bookSlot(slot) {
    if (!user) return fail('Для бронирования необходимо войти в систему.');
    if (!slot || typeof slot !== 'object') return fail('Не указан слот.');
    bookingFormView.reset();
    bookingFormView.fillSlot({ ...slot, startAt: toDate(slot.startAt) });
    goto('#booking');
    return true;
  }

  /* ======================================================================
     Администратор
     ====================================================================== */

  /** Бронь по телефону: addPhoneBooking({phone, game, hall, startAt, people}) */
  function addPhoneBooking({ phone, ...data } = {}) {
    if (!isAdmin()) return fail('Действие доступно только администратору.');
    const client = users.findByPhone(phone);
    if (!client) return fail('Клиент с таким телефоном не найден.');
    return createBooking({ description: 'Бронь по телефону', ...data }, client.fullName);
  }

  function addUser(data = {}) {
    if (!isAdmin()) return fail('Действие доступно только администратору.');
    const obj = {
      description: 'Новый клиент',
      isVip: false,
      ...data,
      id: users.generateId(),
      createdAt: new Date(),
      author: user
    };
    if (!users.addObj(obj)) return fail(users.lastError);
    syncUsers();
    return true;
  }

  function editUser(id, patch) {
    if (!isAdmin()) return fail('Действие доступно только администратору.');
    if (!users.getObj(id)) return fail(`Пользователь с id=${id} не найден.`);
    if (!users.editObj(id, patch)) return fail(users.lastError);

    const updated = users.getObj(id);
    const visible = users.getObjs(0, state.users.shown, { sortBy: 'fullName' });
    refreshEdited(userListView, updated, visible);
    syncList(userListView, visible, users.count());
    return true;
  }

  function removeUser(id) {
    if (!isAdmin()) return fail('Действие доступно только администратору.');
    if (!users.removeObj(id)) return fail(users.lastError);
    userListView.removeItem(id);
    syncUsers();
    return true;
  }

  function loadMoreUsers() {
    state.users.shown += PAGE_SIZE;
    syncUsers();
  }

  /** Подставить пользователя в форму (ссылка «Изменить»). */
  function openUserEdit(id) {
    if (!isAdmin()) return fail('Действие доступно только администратору.');
    const current = users.getObj(id);
    if (!current) return fail(`Пользователь с id=${id} не найден.`);
    userFormView.fill(current);
    goto('#admin-users');
    return true;
  }

  /* ======================================================================
     Пользователь и инициализация
     ====================================================================== */

  /** Сменить текущего пользователя: setUser('Иванов Иван Петрович') или setUser(null). */
  function setUser(name) {
    user = name || null;
    state.bookings.shown = PAGE_SIZE;
    bookingFormView.reset();
    userFormView.reset();
    renderAll();
  }

  /** Перерисовать страницу (после ручной смены переменной user). */
  function refresh() { renderAll(); }

  function init() {
    bookingFormView.fillOptions();
    slotsView.fillOptions();
    adminPhoneView.fillOptions();
    state.slots.date = defaultSlotDate();
    slotsView.setFilter(state.slots);
    renderAll();
  }

  init();

  return {
    // модель — для проверок из консоли
    bookings, users,
    // бронирования
    addObj, editObj, removeObj, cancelObj, loadMore, setFilter, openEdit, openCancel,
    // свободное время
    showFreeSlots, loadMoreSlots, bookSlot,
    // администратор
    addPhoneBooking, addUser, editUser, removeUser, loadMoreUsers, openUserEdit,
    // пользователь
    setUser, refresh,
    // представления — понадобятся в лабораторной 7 (чтение форм)
    views: { bookingFormView, userFormView, adminPhoneView, slotsView }
  };
})();

/* Глобальные функции для вызова из консоли без префикса app. */
Object.entries(app).forEach(([name, value]) => {
  if (typeof value === 'function') window[name] = value;
});
