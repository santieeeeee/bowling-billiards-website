'use strict';

/* ---------- Справочники ---------- */
const GAMES = ['Боулинг', 'Бильярд'];

const HALLS = [
  { address: 'ул. Бобруйская, 9',    capacity: { 'Боулинг': 6, 'Бильярд': 4 } },
  { address: 'пр-т Победителей, 10', capacity: { 'Боулинг': 8, 'Бильярд': 5 } }
];

const BOOKING_STATUSES = { active: 'Активна', cancelled: 'Отменена' };

const MAX_PEOPLE = 12;
const HOUR_MS = 60 * 60 * 1000;
const SLOT_MS = HOUR_MS;          // длительность одной брони — 1 час
const LEAD_TIME_MS = HOUR_MS;     // бронь не ранее чем через 1 час от текущего времени
const WORK_HOURS = { from: 12, to: 23 }; // первый и последний час начала слота

const _booking = (id, description, createdAt, author, game, hall, startAt,
                  people, table, drinks, status, photoLink) => {
  const obj = {
    id,
    description,
    createdAt: new Date(createdAt),
    author,
    game,
    hall,
    startAt: new Date(startAt),
    people,
    table,
    drinks,
    status
  };
  if (photoLink) obj.photoLink = photoLink;
  return obj;
};


const BOOKINGS = [
  _booking('1',  'День рождения друга',        '2026-11-01T10:15:00', _A1, 'Боулинг', _H1, '2026-11-10T19:00:00', 6,  true,  true,  'active',    'images/bowling.jpg'),
  _booking('2',  'Тренировка перед турниром',  '2026-11-03T09:00:00', _A3, 'Бильярд', _H2, '2026-11-12T18:00:00', 2,  false, false, 'active'),
  _booking('3',  'Корпоратив отдела',          '2026-11-04T12:30:00', _A4, 'Боулинг', _H2, '2026-11-14T20:00:00', 12, true,  true,  'active',    'images/bowling.jpg'),
  _booking('4',  'Свидание',                   '2026-11-05T18:40:00', _A5, 'Бильярд', _H1, '2026-11-15T17:00:00', 2,  false, true,  'cancelled'),
  _booking('5',  'Игра с коллегами',           '2026-11-06T11:00:00', _A1, 'Бильярд', _H2, '2026-11-20T18:00:00', 2,  false, false, 'active'),
  _booking('6',  'Семейный вечер',             '2026-11-07T15:20:00', _A6, 'Боулинг', _H1, '2026-11-21T16:00:00', 5,  true,  true,  'active'),
  _booking('7',  'Матч-реванш',                '2026-11-08T21:10:00', _A2, 'Бильярд', _H1, '2026-11-22T19:00:00', 4,  true,  false, 'active'),
  _booking('8',  'Студенческая встреча',       '2026-11-09T13:45:00', _A3, 'Боулинг', _H1, '2026-11-23T15:00:00', 8,  false, true,  'active'),
  _booking('9',  'Детский праздник',           '2026-11-10T10:00:00', _A4, 'Боулинг', _H2, '2026-11-24T14:00:00', 10, true,  true,  'active',    'images/bowling.jpg'),
  _booking('10', 'Вечер пятницы',              '2026-11-11T19:25:00', _A5, 'Бильярд', _H2, '2026-11-27T21:00:00', 3,  false, false, 'cancelled'),
  _booking('11', 'Просто размяться',           '2026-11-12T08:50:00', _A1, 'Боулинг', _H1, '2026-11-29T18:00:00', 3,  false, false, 'active'),
  _booking('12', 'Турнир по бильярду',         '2026-11-13T16:05:00', _A6, 'Бильярд', _H2, '2026-11-30T19:00:00', 5,  true,  true,  'active',    'images/billiards.jpg'),
  _booking('13', 'Встреча выпускников',        '2026-11-14T12:00:00', _A2, 'Боулинг', _H2, '2026-12-02T19:00:00', 12, true,  true,  'active'),
  _booking('14', 'Деловая встреча',            '2026-11-15T09:30:00', _A3, 'Бильярд', _H1, '2026-12-03T13:00:00', 2,  true,  false, 'active'),
  _booking('15', 'Девичник',                   '2026-11-16T17:15:00', _A4, 'Боулинг', _H1, '2026-12-05T20:00:00', 7,  true,  true,  'active'),
  _booking('16', 'Командная игра',             '2026-11-17T14:40:00', _A1, 'Боулинг', _H2, '2026-12-06T17:00:00', 6,  true,  true,  'active'),
  _booking('17', 'Тренировка',                 '2026-11-18T10:20:00', _A5, 'Бильярд', _H1, '2026-12-07T12:00:00', 1,  false, false, 'active'),
  _booking('18', 'Праздник в честь повышения', '2026-11-19T20:00:00', _A6, 'Боулинг', _H1, '2026-12-10T21:00:00', 9,  true,  true,  'cancelled'),
  _booking('19', 'Игра на двоих',              '2026-11-20T18:35:00', _A1, 'Бильярд', _H2, '2026-12-12T19:00:00', 2,  false, true,  'active'),
  _booking('20', 'Новогодний корпоратив',      '2026-11-21T11:11:00', _A3, 'Боулинг', _H2, '2026-12-20T18:00:00', 12, true,  true,  'active'),
  _booking('21', 'Семейный турнир',            '2026-11-22T15:55:00', _A2, 'Бильярд', _H2, '2026-12-21T15:00:00', 4,  true,  false, 'active',    'images/billiards.jpg'),
  _booking('22', 'Рождество с друзьями',       '2026-11-23T19:45:00', _A1, 'Боулинг', _H1, '2026-12-24T19:00:00', 4,  false, true,  'active')
];
