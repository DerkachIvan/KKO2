export const ITEMS = {
  multimeter: {
    id: 'multimeter',
    name: 'Мультиметр 43101',
    kind: 'tool',
    desc: 'Измерение напряжения, фазы и диагностика неисправностей оборудования.'
  },
  breaker_key: {
    id: 'breaker_key',
    name: 'Щитовой ключ',
    kind: 'tool',
    desc: 'Доступ к клеммным коробкам, щиткам и юстировке мачт.'
  },
  soldering_iron: {
    id: 'soldering_iron',
    name: 'Паяльник 220В',
    kind: 'tool',
    desc: 'Пайка фильтров, восстановление дорожек и обрывов схем.'
  },
  wrench: {
    id: 'wrench',
    name: 'Гаечный ключ',
    kind: 'tool',
    desc: 'Механический ремонт генератора, привода антенн и креплений.'
  },
  flashlight: {
    id: 'flashlight',
    name: 'Фонарь монтёра',
    kind: 'tool',
    desc: 'Необходим для работы в обесточенных помещениях и ночных вылазках.'
  },
  fuse: {
    id: 'fuse',
    name: 'Предохранитель ППН',
    kind: 'part',
    desc: 'Заменяет сгоревшую вставку при перегрузке или скачке сети.'
  },
  cable_coil: {
    id: 'cable_coil',
    name: 'Катушка кабеля РК-50',
    kind: 'part',
    desc: 'Используется для сращивания оборванных линий и антенных фидеров.'
  },
  filter_board: {
    id: 'filter_board',
    name: 'Плата фильтра 50 Гц',
    kind: 'part',
    desc: 'Восстанавливает сгоревшие входные каскады приёмников и С-04.'
  },
  relay_block: {
    id: 'relay_block',
    name: 'Релейный блок РЭ-12',
    kind: 'part',
    desc: 'Заменяет залипшие или оплавленные реле на щитах и генераторе.'
  },
  fuel_can: {
    id: 'fuel_can',
    name: 'Канистра дизеля (20 л)',
    kind: 'part',
    desc: 'Заправляет резервный генератор ДГ-12 в генераторной.'
  },
  coolant: {
    id: 'coolant',
    name: 'Хладагент / Термоблок',
    kind: 'part',
    desc: 'Очищает и восстанавливает охлаждение серверной стойки.'
  },
  thermos_coffee: {
    id: 'thermos_coffee',
    name: 'Термос крепкого кофе',
    kind: 'consumable',
    desc: 'Горячий кофе в термосе (+35% бодрости в любое время, даже без света и в лесу).'
  }
};

export const OMTS_SUPPLIES = [
  { id: 'fuel_can', price: 30, target: 'warehouse', desc: 'Доставка на склад: +1 канистра дизеля (20 л) для генератора ДГ-12.' },
  { id: 'coolant', price: 25, target: 'warehouse', desc: 'Доставка на склад: +1 термоблок для охлаждения серверной стойки.' },
  { id: 'fuse', price: 20, target: 'warehouse', desc: 'Доставка на склад: +1 предохранитель ППН для ГРЩ и щитков.' },
  { id: 'cable_coil', price: 30, target: 'warehouse', desc: 'Доставка на склад: +1 катушка коаксиального кабеля РК-50.' },
  { id: 'filter_board', price: 40, target: 'warehouse', desc: 'Доставка на склад: +1 плата фильтра 50 Гц для ремонта радиостойки.' },
  { id: 'relay_block', price: 40, target: 'warehouse', desc: 'Доставка на склад: +1 релейный блок РЭ-12 для генератора и щитов.' },
  { id: 'thermos_coffee', price: 20, target: 'inventory', desc: 'Выдаётся сразу в рюкзак: снимает усталость на вылазке (+35% бодрости).' }
];

export const STATION_UPGRADES = [
  {
    id: 'preamp_mshu',
    name: 'Предусилитель МШУ-2',
    price: 110,
    effectLabel: 'Скорость загрузки +60%, окно захвата сигналов +25%',
    desc: 'Малошумящий антенный усилитель. Значительно упрощает поиск и приём слабых ночных и дальних несущих.'
  },
  {
    id: 'rack_heatsink',
    name: 'Радиатор стойки С-3',
    price: 100,
    effectLabel: 'Нагрев серверной при загрузке −50%',
    desc: 'Дополнительный медный теплоотвод снижает риск аварийного перегрева серверов при скачивании пакетов.'
  },
  {
    id: 'lithium_pack',
    name: 'Литий-ТИ батарея АКБ-М',
    price: 120,
    effectLabel: 'Расход АКБ в походах −35%',
    desc: 'Облегчённая полевая батарея для дальних маршрутов к ПС-03, посту РЭР и Ядру Сектора-0.'
  },
  {
    id: 'grid_stabilizer',
    name: 'Стабилизатор ГРЩ-15',
    price: 130,
    effectLabel: 'Порог перегрузки сети 15.5 кВт вместо 11.5 кВт',
    desc: 'Позволяет держать включёнными все 6 помещений станции одновременно без выбивания автоматов.'
  },
  {
    id: 'diesel_tuning',
    name: 'Форсунка ДГ-12 «Эко»',
    price: 95,
    effectLabel: 'Расход топлива генератора −40%',
    desc: 'Точная настройка ТНВД экономит солярку во время блэкаутов и лимитных отключений РЭС.'
  },
  {
    id: 'omts_dossier',
    name: 'Закрытый тубус ОМТС-74',
    price: 150,
    effectLabel: 'Рассекреченная опись 1974 г. в Архив',
    desc: 'Доступ к закрытому документу снабжения о причинах автономной работы квадрата 87 и обрезке ПС-12.'
  }
];

export const FAULT_CATALOG = {
  blown_fuse: {
    id: 'blown_fuse',
    label: 'Сгорел предохранитель',
    tool: 'breaker_key',
    part: 'fuse',
    minutes: 10,
    stamina: 5,
    desc: 'Цепь защиты разомкнута после скачка напряжения.'
  },
  cable_cut: {
    id: 'cable_cut',
    label: 'Повреждение кабеля',
    tool: 'breaker_key',
    part: 'cable_coil',
    minutes: 18,
    stamina: 10,
    desc: 'Сигнальный или силовой фидер повреждён.'
  },
  overheat: {
    id: 'overheat',
    label: 'Перегрев стойки',
    tool: 'wrench',
    part: 'coolant',
    minutes: 15,
    stamina: 8,
    desc: 'Теплоотвод забит, обработка сигналов заблокирована.'
  },
  desync: {
    id: 'desync',
    label: 'Сбой калибровки / платы',
    tool: 'soldering_iron',
    part: 'filter_board',
    minutes: 15,
    stamina: 7,
    desc: 'Дрейф опорного каскада искажает измерения.'
  },
  relay_wear: {
    id: 'relay_wear',
    label: 'Отказ реле запуска',
    tool: 'wrench',
    part: 'relay_block',
    minutes: 20,
    stamina: 12,
    desc: 'Агрегат не держит номинальную нагрузку.'
  },
  mast_misaligned: {
    id: 'mast_misaligned',
    label: 'Сбит азимут мачты',
    tool: 'wrench',
    part: null,
    minutes: 12,
    stamina: 8,
    desc: 'Порыв ветра или аномалия развернули внешнюю антенну.'
  }
};

export const STATION_ROOMS = [
  {
    id: 'control_room',
    name: 'Диспетчерская',
    short: 'ДИСПЕТЧ.',
    grid: { x: 1, y: 1, w: 2, h: 1 },
    hasBreaker: true,
    desc: 'Главный пульт дежурного РЭС: широкий стол в бумагах, шкаф сменного архива, регистратор РГП-7 и контрольная схема сети.',
    objects: [
      { id: 'pc_main', name: 'Рабочий ПК диспетчера', action: 'terminal:pc', equipId: 'pc_main', desc: 'Отчёт смены, диагностика узлов станции и рутинные наряды.' },
      { id: 'archive_cabinet', name: 'Шкаф сменного архива', action: 'terminal:archive', equipId: null, desc: 'Журналы обходов, найденные бумаги и сохранённые радиопакеты.' },
      { id: 'rgp7_terminal', name: 'Регистратор РГП-7', action: 'terminal:rgp7', equipId: 'rgp7_unit', desc: 'Ручная геопривязка опорных точек и ландшафтная карта.' },
      { id: 'manifest_panel', name: 'Контрольная схема сети', action: 'terminal:manifest', equipId: 'manifest_panel', desc: 'Подключение к подстанциям на 50.00 Гц, сверка отсчётов и протокол ремонта.' }
    ],
    inspectables: [
      {
        id: 'prop_ctrl_desk',
        name: 'Письменный стол дежурного',
        detail: 'Под стеклом столешницы выцветшая сетка частот РЭС, пустая чашка и открытый вахтенный журнал с пометками прежнего монтёра.',
        noteId: 'note_desk_shift',
        minutes: 5
      },
      {
        id: 'prop_ctrl_wallmap',
        name: 'Настенная карта просек ЛЭП-110',
        detail: 'Бумажная синька района. Красным карандашом перечёркнута старая линия на восток, а в центре леса обведена безымянная просека без подписи.',
        loot: { fuse: 1 },
        minutes: 4
      }
    ]
  },
  {
    id: 'radio_room',
    name: 'Радиорубка',
    short: 'РАДИОРУБКА',
    grid: { x: 3, y: 1, w: 2, h: 1 },
    hasBreaker: true,
    desc: 'Тяжёлые стойки приёма эфира, пеленгатор, триангулятор, синхронизатор С-04 и спектрограф водопада. В наушниках тихо шуршит белый шум.',
    objects: [
      { id: 'radio_scanner', name: 'Приёмник поиска сигналов', action: 'terminal:scanner', equipId: 'radio_receiver', desc: 'Широкополосный приёмник 1.00–5.00 МГц, выбор поляризации и поворот антенн.' },
      { id: 'radar_unit', name: 'Пеленгатор подстанций', action: 'terminal:radar', equipId: 'radio_receiver', desc: 'Захват маяков подстанций, сведение азимута и декодер CW/HEX.' },
      { id: 'triangulator_rig', name: 'Прибор триангуляции', action: 'terminal:triangulator', equipId: 'triangulator_rig', desc: 'Перенос азимутов трёх маяков для вычисления координат пересечения.' },
      { id: 's04_unit', name: 'Синхронизатор С-04', action: 'terminal:s04', equipId: 's04_unit', desc: 'Волновое сведение сопряжённых каналов α/β/γ и контроль биений.' },
      { id: 'waterfall_unit', name: 'Спектрограф «Водопад»', action: 'terminal:waterfall', equipId: 'radio_receiver', desc: 'Анализ спектрограммы 3.650 МГц, прослушивание и проявление скрытых меток.' }
    ],
    inspectables: [
      {
        id: 'prop_radio_chassis',
        name: 'Боковой кожух приёмника РЭР',
        detail: 'За стальной стенкой ощущается тёплый ток лампового каскада. Снизу к раме приклеен старый стикер.',
        noteId: 'note_radio_sticky',
        minutes: 4
      },
      {
        id: 'prop_radio_cassettes',
        name: 'Коробка с катушками и лентами',
        detail: 'Половина магнитных лент размагничена, на одной коробке выцарапано «ИСКРА // 50 Гц» — внутри кусок коаксиала.',
        loot: { cable_coil: 1 },
        minutes: 5
      }
    ]
  },
  {
    id: 'server_room',
    name: 'Серверная',
    short: 'СЕРВЕРНАЯ',
    grid: { x: 3, y: 2, w: 1, h: 1 },
    hasBreaker: true,
    desc: 'Шумные стойки телеметрии и буфера загрузки. Воздух сухой и тёплый; при длительной загрузке пакетов кулеры завывают.',
    objects: [
      { id: 'server_panel', name: 'Стойка обработки и охлаждение', action: 'terminal:server', equipId: 'server_rack', desc: 'Состояние процессоров загрузки, температура и охлаждение.' }
    ],
    inspectables: [
      {
        id: 'prop_srv_tray',
        name: 'Сервисный лоток под стойкой',
        detail: 'Среди пыли и старых разъёмов лежит обрывок перфоленты и запасной баллон термоблока.',
        noteId: 'note_server_tape',
        loot: { coolant: 1 },
        minutes: 5
      }
    ]
  },
  {
    id: 'security_post',
    name: 'Видеонаблюдение',
    short: 'ОХРАНА/CCTV',
    grid: { x: 4, y: 2, w: 1, h: 1 },
    hasBreaker: true,
    desc: 'Полутёмный пост с ЭЛТ-мониторами камер периметра, антенного поля, моста и внутренних коридоров.',
    objects: [
      { id: 'cctv_console', name: 'Пульт камер периметра', action: 'terminal:cctv', equipId: 'cctv_system', desc: 'Просмотр 5 камер в реальном времени, ИК-режим и фиксация кадров.' }
    ],
    inspectables: [
      {
        id: 'prop_cctv_drawer',
        name: 'Тумба под мониторами',
        detail: 'Запасные перегоревшие предохранители и потёртый журнал смен охраны.',
        noteId: 'note_cctv_log',
        minutes: 4
      }
    ]
  },
  {
    id: 'electrical_room',
    name: 'Электрощитовая',
    short: 'ЩИТОВАЯ',
    grid: { x: 1, y: 2, w: 1, h: 1 },
    hasBreaker: false,
    desc: 'Главный распределительный щит (ГРЩ) с панелью ЩО-70, вольтметром Э59 и лабораторным частотомером Ч3-54. Стальной гул шин слышен даже сквозь закрытую дверь.',
    objects: [
      { id: 'main_switchboard', name: 'Щит ГРЩ и шины 220В', action: 'terminal:power', equipId: 'switchboard', desc: 'Включение/отключение автоматов комнат, балансировка нагрузки кВт.' },
      { id: 'freq_meter_ch354', name: 'Частотомер-компаратор Ч3-54', action: 'terminal:ch354', equipId: 'freq_meter', desc: 'Замер собственной резонансной частоты подстанций по наводкам фидеров и радиоданным.' }
    ],
    inspectables: [
      {
        id: 'prop_elec_meter',
        name: 'Счётчик СО-И446 и панель ЩО-70',
        detail: 'Алюминиевый диск счётчика крутится неторопливо. При высокой нагрузке кажется, будто он на миг замирает и вздрагивает назад.',
        noteId: 'note_breaker_shch070',
        minutes: 5
      }
    ]
  },
  {
    id: 'generator_room',
    name: 'Генераторная',
    short: 'ГЕНЕРАТОР',
    grid: { x: 1, y: 3, w: 1, h: 1 },
    hasBreaker: false,
    desc: 'Бетонный отсек с резким запахом солярки и масла. По центру закреплён резервный дизель-генератор ДГ-12.',
    objects: [
      { id: 'diesel_gen', name: 'Дизель-генератор ДГ-12', action: 'terminal:power', equipId: 'generator_unit', desc: 'Запуск/остановка генератора, заправка дизелем, диагностика реле.' }
    ],
    inspectables: [
      {
        id: 'prop_gen_toolbox',
        name: 'Ящик с топливными фильтрами',
        detail: 'За промасленной ветошью завалилась старая квитанция 1987 года с записями обходчика.',
        noteId: 'note_gen_kravtsov',
        minutes: 5
      }
    ]
  },
  {
    id: 'workshop',
    name: 'Мастерская',
    short: 'МАСТЕРСКАЯ',
    grid: { x: 2, y: 2, w: 1, h: 1 },
    hasBreaker: true,
    desc: 'Пропитанный канифолью верстак, тиски, зарядная стойка и тёмный угол проявки фотонегативов.',
    objects: [
      { id: 'workbench_station', name: 'Верстак и зарядная стойка', action: 'terminal:workshop', equipId: 'workbench', desc: 'Сборка расходников из комплектующих и зарядка полевого аккумулятора.' },
      { id: 'photo_lab', name: 'Фотоархив // Негатив', action: 'terminal:gallery', equipId: null, desc: 'Просмотр проявленных снимков через негативный светофильтр.' }
    ],
    inspectables: [
      {
        id: 'prop_ws_drawer',
        name: 'Нижний ящик верстака',
        detail: 'На дне лежат паяльная канифоль, запасная плата фильтра и старая схема выпрямителя с припиской.',
        noteId: 'note_workshop_lamp',
        loot: { filter_board: 1 },
        minutes: 6
      }
    ]
  },
  {
    id: 'warehouse',
    name: 'Склад запчастей',
    short: 'СКЛАД',
    grid: { x: 2, y: 3, w: 1, h: 1 },
    hasBreaker: false,
    desc: 'Железные стеллажи с промаркированными ящиками ЗИП, катушками кабеля РК-50, предохранителями и канистрами.',
    objects: [
      { id: 'parts_rack', name: 'Стеллаж инструмента и ЗИП', action: 'terminal:warehouse', equipId: null, desc: 'Взять или сложить инструменты и запасные детали для ремонта.' }
    ],
    inspectables: [
      {
        id: 'prop_wh_crate',
        name: 'Дальний опечатанный ящик «ПС-03»',
        detail: 'Плотная фанера с осыпавшейся сургучной печатью. Внутри опись с частотами телеметрии и запасное реле.',
        noteId: 'note_warehouse_crate',
        loot: { relay_block: 1 },
        minutes: 5
      }
    ]
  },
  {
    id: 'living_quarters',
    name: 'Жилое помещение',
    short: 'ЖИЛБЛОК',
    grid: { x: 3, y: 3, w: 2, h: 1 },
    hasBreaker: true,
    desc: 'Узкая комната отдыха дежурного: железная койка с серым одеялом, электроплитка, жестяная банка кофе и вмурованный сейф.',
    objects: [
      { id: 'bunk_bed', name: 'Койка дежурного (Сон)', action: 'action:sleep', equipId: null, desc: 'Поспать 6 часов для восстановления бодрости.' },
      { id: 'coffee_pot', name: 'Электроплитка и кофе', action: 'action:coffee', equipId: null, desc: 'Сварить крепкий кофе (+25% бодрости за 15 минут).' },
      { id: 'evidence_safe', name: 'Сейф протокола свидетельств', action: 'terminal:evidence', equipId: null, desc: 'Ввод кодового слова и доступ к Директиве №00-Н.' },
      { id: 'engineering_board', name: 'Инженерный тубус (Чертёж №0)', action: 'terminal:engineering', equipId: null, desc: 'Структурная схема Подстанции №0.' }
    ],
    inspectables: [
      {
        id: 'prop_lq_nightstand',
        name: 'Прикроватная тумбочка',
        detail: 'Внутри сложены старые газеты, коробок спичек и недописанное письмо прежнего сменщика.',
        noteId: 'note_bunk_letter',
        minutes: 4
      }
    ]
  }
];

export const TERRITORY_NODES = [
  {
    id: 'base',
    name: 'Станция РЭС «Северный рубеж»',
    x: 255,
    y: 225,
    travelMin: 0,
    batteryCost: 0,
    alwaysVisible: true,
    desc: 'Ваша база: тёплый свет окон в сосняке, металлические ворота и кабель-канал к антеннам.',
    inspectables: [
      {
        id: 'ext_base_gate',
        name: 'Опора ворот и почтовый ящик РЭС',
        detail: 'Свежих писем нет. На опоре намотана оборванная биркой проволока, а в траве под столбом сухо даже после дождя.',
        minutes: 3
      }
    ]
  },
  {
    id: 'antenna_field',
    name: 'Антенное поле (Мачты А1–А3)',
    x: 135,
    y: 125,
    travelMin: 20,
    batteryCost: 4,
    alwaysVisible: true,
    equipId: 'antenna_array',
    desc: 'Три стальные мачты пеленгации и приёмный фидер на бетонных пасынках. Потребуют юстировки после ветра.',
    inspectables: [
      {
        id: 'ext_ant_box',
        name: 'Клеммная коробка мачты А2',
        detail: 'Резиновый уплотнитель потрескался. Внутри приклеена памятка со справочной частотой метеопоста М-36.',
        noteId: 'note_meteo_band',
        minutes: 5
      }
    ]
  },
  {
    id: 'transformer_east',
    name: 'Восточная ТП / Опора ЛЭП-110 [ОБРЕЗ]',
    x: 385,
    y: 130,
    travelMin: 25,
    batteryCost: 5,
    alwaysVisible: true,
    equipId: 'ext_feeder',
    desc: 'Старый разъединитель ЛЭП-110. Силовой провод на восток аккуратно перекушен на высоте трёх метров и уходит в просеку.',
    inspectables: [
      {
        id: 'ext_tp_cabinet',
        name: 'Шкаф разъединителя РЛНД-10',
        detail: 'Изоляторы покрыты мхом, но корпус трансформатора чуть тёплый на ощупь. Рядом в ящике лежит моток кабеля.',
        loot: { cable_coil: 1 },
        minutes: 6
      }
    ]
  },
  {
    id: 'water_tower_87',
    name: 'Заброшенный водонапорный пост (Кв. 87-4)',
    x: 75,
    y: 230,
    travelMin: 30,
    batteryCost: 6,
    alwaysVisible: true,
    desc: 'Кирпичная водонапорная башня 60-х годов. На втором этаже сквозь пыльное стекло ровно горит лампа 100 Вт, хотя проводов к зданию нет.',
    inspectables: [
      {
        id: 'ext_wt_fridge',
        name: 'Холодильник «Донбасс» (1974) внутри поста',
        detail: 'Вилка вытащена из розетки и валяется на полу, но компрессор равномерно гудит на частоте 50 Гц и держит холод.',
        minutes: 6
      },
      {
        id: 'ext_wt_cabinet',
        name: 'Металлический шкаф 2-го этажа',
        detail: 'Под стопкой бланков 1974 года — тетрадь осмотра с Протоколом #089 и запасной предохранитель.',
        noteId: 'note_tower_87',
        loot: { fuse: 1 },
        minutes: 6
      }
    ]
  },
  {
    id: 'forest_cordon',
    name: 'Лесной кордон обходчиков',
    x: 440,
    y: 225,
    travelMin: 30,
    batteryCost: 6,
    alwaysVisible: true,
    desc: 'Срубленная в 70-х сторожка линейщиков на перекрёстке четырёх магистральных просек. Дверь не заперта.',
    inspectables: [
      {
        id: 'ext_cordon_table',
        name: 'Стол обходчиков у окна',
        detail: 'На грубых досках разложены остатки чертежа «Роза Тишины» с пометками об устройстве купола.',
        noteId: 'note_cordon_rose',
        minutes: 6
      },
      {
        id: 'ext_cordon_shed',
        name: 'Топливный навес за кордоном',
        detail: 'Под брезентом нашлась целая канистра солярки для дизель-генератора.',
        loot: { fuel_can: 1 },
        minutes: 5
      }
    ]
  },
  {
    id: 'rer_post_24',
    name: 'Полевой пост РЭР / Вышка (Кв. 24-3)',
    x: 195,
    y: 55,
    travelMin: 40,
    batteryCost: 9,
    alwaysVisible: true,
    desc: 'Заброшенная наблюдательная вышка на северной просеке, где в отчётах зафиксировали разворот беспилотников по дуге 7.2 км.',
    inspectables: [
      {
        id: 'ext_rer_locker',
        name: 'Сейф-шкаф аппаратной будки',
        detail: 'Внутри пыльный журнал регистрации с Протоколом #112 и плата фильтра от старого пеленгатора.',
        noteId: 'note_rer_uav',
        loot: { filter_board: 1 },
        minutes: 7
      }
    ]
  },
  {
    id: 'ravine_bridge',
    name: 'Овраг за старым мостом',
    x: 425,
    y: 345,
    travelMin: 38,
    batteryCost: 8,
    alwaysVisible: true,
    anomalyCharge: true,
    desc: 'Сухая канава под обрезанным проводом за деревянным настилом. На дне оврага резко стихает ветер и шум внешней территории.',
    inspectables: [
      {
        id: 'ext_ravine_ditch',
        name: 'Дно канавы под проводом',
        detail: 'Пахнет озоном и тёплой вольфрамовой проволокой. Индикатор полевого аккумулятора замирает и сам набирает +4% заряда. В трещине камня — вырванный лист карты.',
        noteId: 'note_ravine_2024',
        minutes: 6
      }
    ]
  },
  {
    id: 'ps12',
    name: 'ПС-12 «Сосновый тупик»',
    x: 95,
    y: 340,
    travelMin: 35,
    batteryCost: 8,
    alwaysVisible: true,
    coords: '51 24 12 / 31 09 44',
    loot: { fuse: 1, cable_coil: 1 },
    desc: 'Заброшенный релейный пункт 1968 года. На пустых шинах без кабеля держится стабильное напряжение 220 В.',
    inspectables: [
      {
        id: 'ext_ps12_panel',
        name: 'Контрольная клемма В-2',
        detail: 'Щупы показывают ровно 220.0 В / 50.00 Гц при обрезанном вводе. Слышны три слабых релейных щелчка.',
        minutes: 5
      }
    ]
  },
  {
    id: 'ps08',
    name: 'ПС-08 «Старая переправа»',
    x: 335,
    y: 370,
    travelMin: 45,
    batteryCost: 11,
    alwaysVisible: true,
    coords: '51 26 50 / 31 11 03',
    loot: { filter_board: 1, relay_block: 1 },
    desc: 'Шкаф под настилом старого моста над низиной. Стрелка компаса отклоняется на −7.2°, под досками щёлкает реле.',
    inspectables: [
      {
        id: 'ext_ps08_underdeck',
        name: 'Релейный ящик под настилом',
        detail: 'На крышке выбита старая пометка секции «03». Дважды щёлкает контакт с задержкой, будто эхо отвечает само себе.',
        minutes: 6
      }
    ]
  },
  {
    id: 'ps03',
    name: 'ПС-03 «Слепой створ»',
    x: 300,
    y: 65,
    travelMin: 55,
    batteryCost: 14,
    alwaysVisible: true,
    coords: '51 25 26 / 31 10 44',
    loot: { coolant: 1, fuel_can: 1 },
    desc: 'Секционный пункт у границы купола 7.2 км. Техногенные шумы исчезают, барометрические приборы дают сбой.',
    inspectables: [
      {
        id: 'ext_ps03_frame',
        name: 'Опора створа на границе дуги',
        detail: 'Воздух абсолютно неподвижен. Вдалеке на юг просматривается ровный янтарный отсвет из самой глубины леса.',
        minutes: 6
      }
    ]
  },
  {
    id: 'sector0_core',
    name: 'Подстанция №0 // Ядро Сектора-0',
    x: 245,
    y: 410,
    travelMin: 70,
    batteryCost: 18,
    unlockCheck: (s) =>
      !!s.syncSolved?.core ||
      s.clearanceLevel >= 2 ||
      s.registeredPoints.some((p) => /^51\s+28\s+42$/.test(p.lat) && /^31\s+14\s+18$/.test(p.lon)),
    coords: '51 28 42 / 31 14 18',
    desc: 'Эпицентр Негасимого Контура. Требует строжайшего соблюдения «Правила тишины» (паузы ≥ 4 сек между шагами).',
    inspectables: [
      {
        id: 'ext_core_toroid',
        name: 'Тороидальный резонатор Подстанции №0',
        detail: 'Густой медовый свет 2700 K исходит из неповреждённых ламп на стенах. Стоячая волна 50.00 Гц удерживает всё вокруг в безмолвии.',
        minutes: 5
      }
    ]
  }
];

export function createInitialEquipment() {
  return {
    pc_main: {
      id: 'pc_main',
      name: 'Рабочий ПК диспетчера',
      roomId: 'control_room',
      powerKw: 0.6,
      health: 100,
      temp: 34,
      faults: []
    },
    rgp7_unit: {
      id: 'rgp7_unit',
      name: 'Регистратор РГП-7',
      roomId: 'control_room',
      powerKw: 0.4,
      health: 100,
      temp: 32,
      faults: []
    },
    manifest_panel: {
      id: 'manifest_panel',
      name: 'Контрольная схема сети',
      roomId: 'control_room',
      powerKw: 0.8,
      health: 100,
      temp: 35,
      faults: []
    },
    radio_receiver: {
      id: 'radio_receiver',
      name: 'Радиоприёмный комплекс РЭР',
      roomId: 'radio_room',
      powerKw: 1.8,
      health: 95,
      temp: 39,
      faults: []
    },
    triangulator_rig: {
      id: 'triangulator_rig',
      name: 'Прибор триангуляции',
      roomId: 'radio_room',
      powerKw: 0.7,
      health: 100,
      temp: 33,
      faults: []
    },
    s04_unit: {
      id: 's04_unit',
      name: 'Синхронизатор С-04',
      roomId: 'radio_room',
      powerKw: 1.5,
      health: 96,
      temp: 40,
      faults: []
    },
    server_rack: {
      id: 'server_rack',
      name: 'Серверная стойка обработки',
      roomId: 'server_room',
      powerKw: 2.4,
      health: 94,
      temp: 46,
      faults: []
    },
    cctv_system: {
      id: 'cctv_system',
      name: 'Система видеонаблюдения',
      roomId: 'security_post',
      powerKw: 1.0,
      health: 100,
      temp: 36,
      faults: []
    },
    switchboard: {
      id: 'switchboard',
      name: 'Главный щит ГРЩ',
      roomId: 'electrical_room',
      powerKw: 0.2,
      health: 100,
      temp: 31,
      faults: []
    },
    freq_meter: {
      id: 'freq_meter',
      name: 'Частотомер Ч3-54',
      roomId: 'electrical_room',
      powerKw: 0.5,
      health: 100,
      temp: 30,
      faults: []
    },
    generator_unit: {
      id: 'generator_unit',
      name: 'Дизель-генератор ДГ-12',
      roomId: 'generator_room',
      powerKw: 0,
      health: 92,
      temp: 42,
      faults: []
    },
    workbench: {
      id: 'workbench',
      name: 'Верстак мастерской',
      roomId: 'workshop',
      powerKw: 0.5,
      health: 100,
      temp: 28,
      faults: []
    },
    antenna_array: {
      id: 'antenna_array',
      name: 'Внешние антенные мачты',
      roomId: 'territory:antenna_field',
      powerKw: 0.6,
      health: 95,
      temp: 18,
      alignment: 92,
      mastTuning: [58, 44, 70],
      mastTargets: [62, 40, 74],
      faults: []
    },
    ext_feeder: {
      id: 'ext_feeder',
      name: 'Внешний ввод ЛЭП-110',
      roomId: 'territory:transformer_east',
      powerKw: 0,
      health: 88,
      temp: 18,
      faults: []
    }
  };
}
