'use strict';


(function () {
  const PAGE_SIZE = 10;
  const ADMINS = ['Марцинкевич Юстина Юрьевна'];
  const STORAGE = {
    bookings: 'bb.bookings',
    users: 'bb.users',
    session: 'bb.session'   // телефон вошедшего пользователя
  };

  /*данные берутся из localStorage; если пусто — из data.js */
  const bookings = new BookingCollection(BOOKINGS, STORAGE.bookings);
  const users = new UserCollection(USERS, STORAGE.users);

  
  const headerView = new HeaderView();
  const homeView = new HomeView();
  const loginView = new LoginView();
  const bookingListView = new BookingListView();
  const bookingFilterView = new BookingFilterView();
  const slotsView = new FreeSlotsView();
  const bookingFormView = new BookingFormView();
  const cancelView = new CancelView();
  const errorView = new ErrorView();
  const userListView = new UserListView();
  const userFormView = new UserFormView();
  const adminPhoneView = new AdminPhoneView();

  const state = {
    bookings: { status: '', sortOrder: 'asc', shown: PAGE_SIZE },
    slots: { game: '', hall: '', date: null, sortBy: 'time', shown: PAGE_SIZE },
    users: { shown: PAGE_SIZE }
  };
  let user = null;            // ФИО текущего пользователя или null (гость)
  let pendingCancelId = null; // бронь, ожидающая подтверждения отмены

  const isAdmin = () => user !== null && ADMINS.includes(user);
  const goto = hash => { location.hash = hash; };
  const toDate = v => (v instanceof Date ? v : new Date(v));
  const canModify = b => Boolean(user) && (isAdmin() || b.author === user);

  function fail(message) {
    console.warn(message);
    errorView.show(message);
    goto('#error');
    return false;
  }

  function normalize(data) {
    const copy = { ...data };
    if (copy.startAt !== undefined) copy.startAt = toDate(copy.startAt);
    return copy;
  }

  function readSession() {
    try {
      const phone = localStorage.getItem(STORAGE.session);
      const found = phone ? users.findByPhone(phone) : null;
      return found ? found.fullName : null;
    } catch (e) {
      return null;
    }
  }

  function writeSession(phone) {
    try {
      if (phone) localStorage.setItem(STORAGE.session, phone);
      else localStorage.removeItem(STORAGE.session);
    } catch (e) {
      console.warn('Не удалось сохранить сессию:', e);
    }
  }

  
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

  function syncList(view, visible, total) {
    view.retain(visible.map(o => o.id));
    visible.forEach((o, i) => { if (!view.has(o.id)) view.addItem(o, i); });
    view.setMoreVisible(total > visible.length);
  }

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

  function addBooking(data) {
    if (!user) return fail('Для бронирования необходимо войти в систему.');
    return createBooking(data, user);
  }

  function editBooking(id, patch) {
    const current = bookings.getObj(id);
    if (!current) return fail(`Бронь с id=${id} не найдена.`);
    if (!canModify(current)) return fail('Нельзя изменять чужую бронь.');
    if (!bookings.editObj(id, normalize(patch))) return fail(bookings.lastError);

    const updated = bookings.getObj(id);
    const { visible, total } = bookingsPage();
    refreshEdited(bookingListView, updated, visible);
    syncList(bookingListView, visible, total);
    syncHome();
    syncSlots();
    return true;
  }

  function loadMoreBookings() {
    state.bookings.shown += PAGE_SIZE;
    syncBookings();
  }

  function applyBookingFilter({ status, sortOrder }) {
    state.bookings.status = status;
    state.bookings.sortOrder = sortOrder;
    state.bookings.shown = PAGE_SIZE;
    const { visible, total } = bookingsPage();
    bookingListView.render(visible);
    bookingListView.setMoreVisible(total > visible.length);
  }

  function openEdit(id) {
    const current = bookings.getObj(id);
    if (!current) return fail(`Бронь с id=${id} не найдена.`);
    if (!canModify(current)) return fail('Нельзя изменять чужую бронь.');
    bookingFormView.fill(current);
    goto('#booking');
    return true;
  }

  function openCancel(id) {
    const current = bookings.getObj(id);
    if (!current) return fail(`Бронь с id=${id} не найдена.`);
    if (!canModify(current)) return fail('Нельзя отменять чужую бронь.');
    pendingCancelId = id;
    cancelView.show(current);
    goto('#cancel');
    return true;
  }

  function confirmCancel() {
    if (pendingCancelId === null) return fail('Не выбрана бронь для отмены.');
    const id = pendingCancelId;
    pendingCancelId = null;
    if (editBooking(id, { status: 'cancelled' })) goto('#my-bookings');
  }

  function showFreeSlots(options) {
    const next = { ...state.slots, ...options, shown: PAGE_SIZE };
    next.date = options.date ? toDate(options.date) : defaultSlotDate();
    Object.assign(state.slots, next);
    slotsView.setFilter(state.slots);
    syncSlots();
  }

  function loadMoreSlots() {
    state.slots.shown += PAGE_SIZE;
    syncSlots();
  }

  function bookSlot(slot) {
    if (!user) { fail('Для бронирования необходимо войти в систему.'); return; }
    bookingFormView.reset();
    bookingFormView.fillSlot(slot);
    goto('#booking');
  }

  /* администратор */
  function addPhoneBooking({ phone, ...data }) {
    if (!isAdmin()) return fail('Действие доступно только администратору.');
    const client = users.findByPhone(phone);
    if (!client) return fail('Клиент с таким телефоном не найден.');
    return createBooking({ description: 'Бронь по телефону', ...data }, client.fullName);
  }

  function addUser(data) {
    if (!isAdmin()) return fail('Действие доступно только администратору.');
    const obj = {
      description: 'Новый клиент',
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

  function openUserEdit(id) {
    if (!isAdmin()) return fail('Действие доступно только администратору.');
    const current = users.getObj(id);
    if (!current) return fail(`Пользователь с id=${id} не найден.`);
    userFormView.fill(current);
    goto('#admin-users');
    return true;
  }

  /* вход и выход */
  function login(phone) {
    const found = users.findByPhone(phone);
    if (!found) return fail('Пользователь с таким телефоном не найден.');
    user = found.fullName;
    writeSession(found.phone);
    state.bookings.shown = PAGE_SIZE;
    loginView.reset();
    renderAll();
    goto('#home');
    return true;
  }

  function logout() {
    user = null;
    pendingCancelId = null;
    writeSession(null);
    bookingFormView.reset();
    userFormView.reset();
    renderAll();
    goto('#home');
  }

  function resetData() {
    if (!window.confirm('Сбросить все данные к начальным и выйти из системы?')) return;
    Object.values(STORAGE).forEach(key => localStorage.removeItem(key));
    location.hash = '#home';
    location.reload();
  }

  
  function onSubmit(selector, handler) {
    $(selector).addEventListener('submit', event => {
      event.preventDefault();
      handler();
    });
  }

  function delegate(container, handlers) {
    container.addEventListener('click', event => {
      const target = event.target.closest('[data-action]');
      if (!target || !container.contains(target)) return;
      const handler = handlers[target.dataset.action];
      if (handler) handler(target.dataset);
    });
  }

  function bindEvents() {
    // вход / выход
    onSubmit('#login-form', () => login(loginView.read()));
    $('#logout').addEventListener('click', logout);

    // бронирование
    onSubmit('#booking-form', () => {
      const data = bookingFormView.read();
      const id = bookingFormView.editId;
      const ok = id ? editBooking(id, data) : addBooking(data);
      if (ok) {
        bookingFormView.reset();
        goto('#my-bookings');
      }
    });
    $('#booking-cancel').addEventListener('click', () => bookingFormView.reset());

    // фильтры
    onSubmit('#my-toolbar', () => applyBookingFilter(bookingFilterView.read()));
    onSubmit('#slots-toolbar', () => {
      const filter = slotsView.readFilter();
      showFreeSlots({ ...filter, date: filter.date || null });
    });

    // пагинация
    $('#my-more').addEventListener('click', loadMoreBookings);
    $('#slots-more').addEventListener('click', loadMoreSlots);
    $('#users-more').addEventListener('click', loadMoreUsers);

    // подтверждение отмены
    $('#cancel-confirm').addEventListener('click', confirmCancel);

    // администратор
    onSubmit('#phone-booking-form', () => {
      if (addPhoneBooking(adminPhoneView.read())) adminPhoneView.reset();
    });
    onSubmit('#user-form', () => {
      const data = userFormView.read();
      const id = userFormView.editId;
      const ok = id ? editUser(id, data) : addUser(data);
      if (ok) userFormView.reset();
    });

    //делегирование
    delegate($('#my-bookings-list'), {
      edit: ({ id }) => openEdit(id),
      cancel: ({ id }) => openCancel(id)
    });
    delegate($('#slots-list'), {
      book: ({ hall, game, start }) => bookSlot({ hall, game, startAt: new Date(Number(start)) })
    });
    delegate($('#users-list'), {
      'edit-user': ({ id }) => openUserEdit(id),
      'delete-user': ({ id }) => {
        const target = users.getObj(id);
        if (target && window.confirm(`Удалить пользователя «${target.fullName}»?`)) removeUser(id);
      }
    });
    // ссылки «Забронировать» в меню и на главной открывают чистую форму
    delegate(document, { 'new-booking': () => bookingFormView.reset() });

    $('#reset-data').addEventListener('click', resetData);
  }

  
  function init() {
    user = readSession();
    bookingFormView.fillOptions();
    slotsView.fillOptions();
    adminPhoneView.fillOptions();
    state.slots.date = defaultSlotDate();
    slotsView.setFilter(state.slots);
    renderAll();
    bindEvents();
  }

  init();
})();
