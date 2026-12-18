'use strict';


function runTests() {
  let passed = 0;
  let failed = 0;

  const check = (name, actual, expected) => {
    const ok = JSON.stringify(actual) === JSON.stringify(expected);
    if (ok) { passed++; console.log(`✔ ${name}`); }
    else { failed++; console.error(`✘ ${name}`, { actual, expected }); }
  };

  const future = (days, hour = 15) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    d.setHours(hour, 0, 0, 0);
    return d;
  };

  const mk = (over = {}) => ({
    id: '100',
    description: 'Тестовая бронь',
    createdAt: new Date(),
    author: 'Тестов Тест',
    game: 'Бильярд',
    hall: HALLS[0].address,
    startAt: future(10),
    people: 2,
    table: false,
    drinks: false,
    status: 'active',
    ...over
  });

  const ids = list => list.map(o => o.id);
  const A1 = 'Старовойтов Илья Александрович';

  console.group('getObjs: пагинация, фильтры, сортировка');
  let c = new BookingCollection(BOOKINGS);
  check('в коллекции 22 объекта', c.size, 22);
  check('getObjs(0, 10) — первые 10 по дате создания', ids(c.getObjs(0, 10)),
        ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
  check('getObjs(10, 10) — начиная с 11-го', ids(c.getObjs(10, 10))[0], '11');
  check('getObjs(20, 10) — остаток (2 шт.)', c.getObjs(20, 10).length, 2);
  check('getObjs() — значения по умолчанию (10 шт.)', c.getObjs().length, 10);
  check('фильтр по автору', c.getObjs(0, 100, { author: A1 }).length, 6);
  check('фильтр по виду игры', c.getObjs(0, 100, { game: 'Бильярд' }).length, 10);
  check('фильтр по залу', c.getObjs(0, 100, { hall: HALLS[1].address }).length, 11);
  check('фильтр по количеству человек', c.getObjs(0, 100, { people: 12 }).length, 3);
  check('фильтр по описанию (без регистра)', c.getObjs(0, 100, { description: 'КОРПОРАТИВ' }).length, 2);
  check('фильтр по статусу', c.getObjs(0, 100, { status: 'cancelled' }).length, 3);
  check('фильтр по столику', c.getObjs(0, 100, { table: false }).length, 9);
  check('фильтр по наличию фото (photoLink)', c.getObjs(0, 100, { photoLink: 'images/' }).length, 5);
  check('составной фильтр автор + статус', c.getObjs(0, 100, { author: A1, status: 'cancelled' }).length, 0);
  check('диапазон startAtFrom / startAtTo',
        c.getObjs(0, 100, { startAtFrom: new Date('2026-12-01T00:00:00'), startAtTo: new Date('2026-12-08T00:00:00') }).length, 5);
  check('фильтр по дню (startAt)', c.getObjs(0, 100, { startAt: new Date('2026-12-02T10:00:00') }).length, 1);
  check('сортировка people по убыванию', ids(c.getObjs(0, 3, { sortBy: 'people', sortOrder: 'desc' })), ['3', '13', '20']);
  check('сортировка по startAt по убыванию', c.getObjs(0, 1, { sortBy: 'startAt', sortOrder: 'desc' })[0].id, '22');
  check('сортировка по id (числа как числа)', ids(c.getObjs(0, 3, { sortBy: 'id', sortOrder: 'desc' })), ['22', '21', '20']);
  check('[невалидно] skip < 0', c.getObjs(-1, 10), []);
  check('[невалидно] top не число', c.getObjs(0, 'a'), []);
  check('[невалидно] skip дробный', c.getObjs(1.5, 10), []);
  check('[невалидно] sortBy неизвестное поле', c.getObjs(0, 10, { sortBy: 'foo' }), []);
  check('[невалидно] sortOrder', c.getObjs(0, 10, { sortOrder: 'up' }), []);
  check('[невалидно] filterConfig не объект', c.getObjs(0, 10, 'abc'), []);
  check('getObjs возвращает копии (внутренний массив не меняется)',
        (() => { const o = c.getObjs(0, 1)[0]; o.description = 'ХАК'; return c.getObj('1').description; })(),
        'День рождения друга');
  console.groupEnd();

  console.group('getObj');
  check('существующий id', c.getObj('5').id, '5');
  check('несуществующий id', c.getObj('999'), null);
  check('[невалидно] id не строка', c.getObj(5), null);
  console.groupEnd();

  console.group('validateObj');
  check('валидный объект', c.validateObj(mk()), true);
  check('валидный объект с photoLink', c.validateObj(mk({ photoLink: 'images/bowling.jpg' })), true);
  check('[невалидно] нет author', (() => { const o = mk(); delete o.author; return c.validateObj(o); })(), false);
  check('[невалидно] пустой author', c.validateObj(mk({ author: '   ' })), false);
  check('[невалидно] description длиной 200', c.validateObj(mk({ description: 'x'.repeat(200) })), false);
  check('description длиной 199 — ок', c.validateObj(mk({ description: 'x'.repeat(199) })), true);
  check('[невалидно] пустой description', c.validateObj(mk({ description: '' })), false);
  check('[невалидно] createdAt — строка', c.validateObj(mk({ createdAt: '2026-01-01' })), false);
  check('[невалидно] startAt — Invalid Date', c.validateObj(mk({ startAt: new Date('abc') })), false);
  check('[невалидно] people = 0', c.validateObj(mk({ people: 0 })), false);
  check('[невалидно] people = 13', c.validateObj(mk({ people: 13 })), false);
  check('[невалидно] people — строка', c.validateObj(mk({ people: '2' })), false);
  check('[невалидно] неизвестная игра', c.validateObj(mk({ game: 'Керлинг' })), false);
  check('[невалидно] неизвестный зал', c.validateObj(mk({ hall: 'ул. Неизвестная, 1' })), false);
  check('[невалидно] photoLink — число', c.validateObj(mk({ photoLink: 123 })), false);
  check('[невалидно] table — не boolean', c.validateObj(mk({ table: 'да' })), false);
  check('[невалидно] неизвестный статус', c.validateObj(mk({ status: 'done' })), false);
  check('[невалидно] null', c.validateObj(null), false);
  check('[невалидно] массив', c.validateObj([]), false);
  console.groupEnd();

  console.group('addObj');
  c = new BookingCollection(BOOKINGS);
  check('валидный объект добавляется', c.addObj(mk()), true);
  check('размер вырос', c.size, 23);
  check('[невалидно] повтор id', c.addObj(mk()), false);
  check('[невалидно] структура', c.addObj(mk({ id: '101', people: 0 })), false);
  check('[невалидно] время в прошлом', c.addObj(mk({ id: '102', startAt: new Date(Date.now() - 86400000) })), false);
  check('[невалидно] раньше чем через 1 час', c.addObj(mk({ id: '103', startAt: new Date(Date.now() + 30 * 60000) })), false);
  check('[невалидно] не объект', c.addObj('строка'), false);

  const small = new BookingCollection();
  const results = [];
  for (let i = 1; i <= 6; i++) results.push(small.addObj(mk({ id: String(i) })));
  check('в зале 4 стола — пятая и шестая брони на то же время отклонены', results, [true, true, true, true, false, false]);
  check('сообщение «время занято»', small.lastError.includes('занято'), true);
  check('отменённая бронь не занимает стол', small.addObj(mk({ id: '7', status: 'cancelled' })), true);
  console.groupEnd();

  console.group('editObj');
  c = new BookingCollection(BOOKINGS);
  check('изменить description', c.editObj('1', { description: 'Новая информация' }), true);
  check('description изменился', c.getObj('1').description, 'Новая информация');
  check('остальные поля не тронуты', c.getObj('1').people, 6);
  check('изменить несколько полей', c.editObj('1', { people: 3, drinks: false }), true);
  check('добавить photoLink', c.editObj('1', { photoLink: 'images/billiards.jpg' }), true);
  check('удалить photoLink (null)', c.editObj('1', { photoLink: null }) && c.getObj('1').photoLink, undefined);
  check('перенос брони на свободное будущее время', c.editObj('1', { startAt: future(20, 14) }), true);
  check('отмена брони через status', c.editObj('5', { status: 'cancelled' }), true);
  check('[невалидно] менять id', c.editObj('1', { id: '99' }), false);
  check('[невалидно] менять author', c.editObj('1', { author: 'Хакер' }), false);
  check('[невалидно] менять createdAt', c.editObj('1', { createdAt: new Date() }), false);
  check('[невалидно] people = 99', c.editObj('1', { people: 99 }), false);
  check('[невалидно] неизвестное поле', c.editObj('1', { color: 'red' }), false);
  check('[невалидно] пустой patch', c.editObj('1', {}), false);
  check('[невалидно] patch — не объект', c.editObj('1', 'abc'), false);
  check('[невалидно] несуществующий id', c.editObj('999', { people: 2 }), false);
  check('[невалидно] перенос в прошлое', c.editObj('1', { startAt: new Date(Date.now() - 86400000) }), false);
  check('после неудачной правки объект не изменился', c.getObj('1').people, 3);

  const busy = new BookingCollection();
  for (let i = 1; i <= 4; i++) busy.addObj(mk({ id: String(i) }));
  busy.addObj(mk({ id: '5', startAt: future(11) }));
  check('[невалидно] перенос на занятое время', busy.editObj('5', { startAt: future(10) }), false);
  check('сообщение об ошибке занятости', busy.lastError.includes('занято'), true);
  console.groupEnd();

  console.group('removeObj, addAll, clear');
  c = new BookingCollection(BOOKINGS);
  check('removeObj существующего', c.removeObj('2'), true);
  check('после удаления getObj → null', c.getObj('2'), null);
  check('[невалидно] повторное удаление', c.removeObj('2'), false);
  check('[невалидно] id не строка', c.removeObj(3), false);

  const e = new BookingCollection();
  const rejected = e.addAll([mk({ id: '1' }), mk({ id: '2', people: 0 }), mk({ id: '3', startAt: future(11) })]);
  check('addAll: добавлено 2, отклонён 1', [e.size, rejected.length, rejected[0].id], [2, 1, '2']);
  check('[невалидно] addAll не массив', e.addAll('abc'), []);
  e.clear();
  check('clear очищает коллекцию', e.size, 0);
  check('generateId для пустой коллекции', e.generateId(), '1');
  check('generateId для коллекции из 22 элементов', new BookingCollection(BOOKINGS).generateId(), '23');
  console.groupEnd();

  console.group('getFreeSlots, isSlotFree');
  c = new BookingCollection(BOOKINGS);
  const slots = c.getFreeSlots({ date: future(30) });
  check('слоты на будущий день: 2 зала × 2 игры × 12 часов = 48', slots.length, 48);
  check('фильтр по игре и залу', c.getFreeSlots({ date: future(30), game: 'Бильярд', hall: HALLS[0].address }).length, 12);
  check('слоты на вчера — пустой массив', c.getFreeSlots({ date: future(-1) }), []);
  check('[невалидно] неверная дата', c.getFreeSlots({ date: 'abc' }), []);
  check('isSlotFree для свободного времени', c.isSlotFree(HALLS[0].address, 'Боулинг', future(30)), true);
  check('занятый слот: уменьшается число свободных',
        (() => {
          const t = new BookingCollection();
          t.addObj(mk({ id: '1', game: 'Боулинг', startAt: future(5, 15) }));
          const s = t.getFreeSlots({ date: future(5), game: 'Боулинг', hall: HALLS[0].address });
          return s.find(x => x.startAt.getHours() === 15).free;
        })(), 5);
  console.groupEnd();

  console.group('UserCollection');
  const u = new UserCollection(USERS);
  const newUser = (over = {}) => ({
    id: '50', description: 'Тест', createdAt: new Date(), author: 'Администратор',
    fullName: 'Тестов Тест Тестович', phone: '+375 29 000-00-01', isVip: false, ...over
  });
  check('в коллекции 20 пользователей', u.size, 20);
  check('фильтр VIP', u.getObjs(0, 100, { isVip: true }).length, 5);
  check('поиск по ФИО', u.getObjs(0, 100, { fullName: 'иванов' }).length, 2);
  check('сортировка по ФИО', u.getObjs(0, 1, { sortBy: 'fullName' })[0].fullName, 'Белова Ксения Андреевна');
  check('валидный пользователь', u.validateObj(newUser()), true);
  check('[невалидно] телефон не по формату', u.validateObj(newUser({ phone: '12345' })), false);
  check('[невалидно] ФИО из одного слова', u.validateObj(newUser({ fullName: 'Тестов' })), false);
  check('[невалидно] цифры в ФИО', u.validateObj(newUser({ fullName: 'Тест1 Тест2' })), false);
  check('addObj нового пользователя', u.addObj(newUser()), true);
  check('[невалидно] дубликат телефона', u.addObj(newUser({ id: '51' })), false);
  check('editObj: сделать VIP', u.editObj('50', { isVip: true }), true);
  check('[невалидно] editObj: занятый телефон', u.editObj('50', { phone: '+375 33 382-15-49' }), false);
  check('findByPhone в любом формате', u.findByPhone('375333821549').fullName, 'Старовойтов Илья Александрович');
  check('findByPhone: не найден', u.findByPhone('+375 00 000-00-00'), null);
  check('removeObj пользователя', u.removeObj('50'), true);
  console.groupEnd();

  console.group('save / restore (localStorage)');
  if (typeof localStorage === 'undefined') {
    console.warn('localStorage недоступен — группа пропущена');
  } else {
    const key = 'bb.test.bookings';
    localStorage.removeItem(key);

    const first = new BookingCollection(BOOKINGS, key);
    check('первый запуск: хранилище заполнено начальными данными',
          JSON.parse(localStorage.getItem(key)).length, 22);

    first.addObj(mk({ id: '100' }));
    first.editObj('1', { description: 'Сохранено' });
    first.removeObj('2');

    const second = new BookingCollection(BOOKINGS, key);
    check('после перезагрузки данные из хранилища, а не начальные', second.size, 22);
    check('добавленная бронь сохранилась', second.getObj('100') !== null, true);
    check('изменение сохранилось', second.getObj('1').description, 'Сохранено');
    check('удаление сохранилось', second.getObj('2'), null);
    check('даты восстановлены как Date',
          second.getObj('1').startAt instanceof Date && second.getObj('1').createdAt instanceof Date, true);

    localStorage.setItem(key, 'это не JSON');
    check('повреждённые данные → начальный набор', new BookingCollection(BOOKINGS, key).size, 22);

    const third = new BookingCollection(BOOKINGS, key);
    third.clear();
    check('clear тоже сохраняется (пустой массив не пересоздаётся из начальных данных)',
          new BookingCollection(BOOKINGS, key).size, 0);

    check('без ключа ничего не сохраняется', new BookingCollection(BOOKINGS).save(), false);
    localStorage.removeItem(key);
  }
  console.groupEnd();

  console.log(`%cИтого: пройдено ${passed}, провалено ${failed}`,
              `font-weight:bold;color:${failed ? 'crimson' : 'green'}`);
  return { passed, failed };
}
