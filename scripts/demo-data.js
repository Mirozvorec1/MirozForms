// Статические демонстрационные данные MirozForms.
//
// Лежат отдельным файлом (не в хранилище и не в тестовом скрипте), чтобы
// приложение могло показать осмысленные тесты и аналитику сразу после
// открытия index.html — даже офлайн по file://.
//
// При первом запуске новой версии tests-store.js переносит эти данные в
// localStorage. Свои тесты и результаты пользователя при этом сохраняются.
window.MIROZ_DEMO = {
  version: "3",

  tests: [
    {
      id: "math",
      title: "Дроби и проценты",
      glyph: "½",
      cover: "orange",
      draft: false,
      timeLimit: 15,
      attempts: 3,
      questions: [
        {
          type: "choice",
          text: "Сколько процентов составляет 1/2?",
          options: ["25%", "50%", "75%"],
          correct: [1],
          points: 0,
          required: true
        },
        {
          type: "choice",
          text: "Какие дроби равны 1/2?",
          options: ["2/4", "3/6", "2/3", "4/8"],
          correct: [0, 1, 3],
          points: 0,
          required: true
        },
        {
          type: "choice",
          text: "Чему равна сумма 1/4 + 1/4?",
          options: ["1/2", "1/4", "1"],
          correct: [0],
          points: 0,
          required: true
        },
        {
          type: "text",
          text: "Запишите 0,75 в виде несократимой обыкновенной дроби.",
          correctText: "3/4",
          placeholder: "Например, 1/2",
          points: 0,
          required: true
        },
        {
          type: "text",
          text: "Что было самым сложным? (необязательно)",
          correctText: "",
          placeholder: "Пара слов о задании",
          points: 0,
          required: false
        }
      ]
    },
    {
      id: "history",
      title: "История XX века",
      glyph: "XX",
      cover: "blue",
      draft: false,
      timeLimit: 0,
      attempts: 2,
      questions: [
        {
          type: "choice",
          text: "В каком году началась Вторая мировая война?",
          options: ["1914", "1939", "1945"],
          correct: [1],
          points: 1,
          required: true
        },
        {
          type: "choice",
          text: "Какие события связаны с 1991 годом?",
          options: [
            "Распад СССР",
            "Первый полёт человека в космос",
            "Августовский путч",
            "Начало Второй мировой войны"
          ],
          correct: [0, 2],
          points: 2,
          required: true
        },
        {
          type: "text",
          text: "Назовите фамилию первого космонавта.",
          correctText: "Гагарин",
          placeholder: "Фамилия",
          points: 1,
          required: true
        },
        {
          type: "choice",
          text: "Кто был первым президентом России?",
          options: ["Борис Ельцин", "Михаил Горбачёв", "Владимир Путин"],
          correct: [0],
          points: 0,
          required: true
        },
        {
          type: "text",
          text: "Что запомнилось больше всего? (необязательно)",
          correctText: "",
          placeholder: "Комментарий",
          points: 0,
          required: false
        }
      ]
    },
    {
      id: "russian",
      title: "Орфография",
      glyph: "Аа",
      cover: "green",
      draft: false,
      timeLimit: 0,
      attempts: 0,
      questions: [
        {
          type: "choice",
          text: "В каком слове допущена ошибка?",
          options: ["собака", "карова", "молоко"],
          correct: [1],
          points: 0,
          required: true
        },
        {
          type: "choice",
          text: "Как пишется «не» с глаголами?",
          options: ["Слитно", "Раздельно", "Через дефис"],
          correct: [1],
          points: 0,
          required: true
        },
        {
          type: "text",
          text: "Вставьте пропущенную букву: «прив_т»",
          correctText: "е",
          placeholder: "Одна буква",
          points: 0,
          required: true
        },
        {
          type: "text",
          text: "Какое правило даётся сложнее всего? (необязательно)",
          correctText: "",
          placeholder: "Коротко о себе",
          points: 0,
          required: false
        }
      ]
    }
  ],

  // Готовые прохождения для демонстрации аналитики. hoursAgo — сколько часов
  // назад было прохождение (дата считается от момента первого запуска).
  attempts: [
    {
      testId: "math",
      name: "Анна Смирнова",
      score: 3,
      total: 4,
      scoring: "correct",
      hoursAgo: 240,
      text: { 3: "3/4", 4: "Пока всё понятно" }
    },
    {
      testId: "math",
      name: "Иван Петров",
      score: 2,
      total: 4,
      scoring: "correct",
      hoursAgo: 216,
      text: { 3: "0,75", 4: "Сложно с процентами" }
    },
    {
      testId: "math",
      name: "Мария Козлова",
      score: 4,
      total: 4,
      scoring: "correct",
      hoursAgo: 192,
      text: { 3: "3/4", 4: "Интересно" }
    },
    {
      testId: "math",
      name: "Анна Смирнова",
      score: 4,
      total: 4,
      scoring: "correct",
      hoursAgo: 144,
      text: { 3: "3/4", 4: "Стало понятнее" }
    },
    {
      testId: "math",
      name: "Пётр Волков",
      score: 1,
      total: 4,
      scoring: "correct",
      hoursAgo: 120,
      text: { 3: "3/4", 4: "" }
    },
    {
      testId: "math",
      name: "Ольга Соколова",
      score: 3,
      total: 4,
      scoring: "correct",
      hoursAgo: 72,
      text: { 3: "3/4", 4: "Хочу больше практики" }
    },
    {
      testId: "math",
      name: "Дмитрий Орлов",
      score: 0,
      total: 4,
      scoring: "correct",
      hoursAgo: 48,
      text: { 3: "0,75", 4: "Не понял дроби" }
    },
    {
      testId: "math",
      name: "Екатерина Лебедева",
      score: 4,
      total: 4,
      scoring: "correct",
      hoursAgo: 24,
      text: { 3: "3/4", 4: "Спасибо" }
    },
    {
      testId: "math",
      name: "Никита Морозов",
      score: 2,
      total: 4,
      scoring: "correct",
      hoursAgo: 2,
      text: { 3: "3/4", 4: "" }
    },
    {
      testId: "history",
      name: "Анна Смирнова",
      score: 3,
      total: 4,
      scoring: "points",
      hoursAgo: 264,
      text: { 2: "Гагарин", 4: "Интересный раздел" }
    },
    {
      testId: "history",
      name: "Иван Петров",
      score: 4,
      total: 4,
      scoring: "points",
      hoursAgo: 216,
      text: { 2: "Гагарин", 4: "" }
    },
    {
      testId: "history",
      name: "Мария Козлова",
      score: 2,
      total: 4,
      scoring: "points",
      hoursAgo: 168,
      text: { 2: "Армстронг", 4: "Хочу больше дат" }
    },
    {
      testId: "history",
      name: "Пётр Волков",
      score: 1,
      total: 4,
      scoring: "points",
      hoursAgo: 120,
      text: { 2: "Гагарин", 4: "" }
    },
    {
      testId: "history",
      name: "Ольга Соколова",
      score: 4,
      total: 4,
      scoring: "points",
      hoursAgo: 96,
      text: { 2: "Гагарин", 4: "Всё понравилось" }
    },
    {
      testId: "history",
      name: "Дмитрий Орлов",
      score: 0,
      total: 4,
      scoring: "points",
      hoursAgo: 72,
      text: { 2: "Терешкова", 4: "Сложно" }
    },
    {
      testId: "history",
      name: "Екатерина Лебедева",
      score: 3,
      total: 4,
      scoring: "points",
      hoursAgo: 24,
      text: { 2: "Гагарин", 4: "" }
    },
    {
      testId: "history",
      name: "Никита Морозов",
      score: 4,
      total: 4,
      scoring: "points",
      hoursAgo: 3,
      text: { 2: "Гагарин", 4: "Отлично" }
    },
    {
      testId: "history",
      name: "Никита Морозов",
      score: 4,
      total: 4,
      scoring: "points",
      hoursAgo: 2,
      text: { 2: "Гагарин", 4: "Повторил" }
    },
    {
      testId: "russian",
      name: "Анна Смирнова",
      score: 3,
      total: 3,
      scoring: "correct",
      hoursAgo: 192,
      text: { 2: "е", 3: "Путаюсь в суффиксах" }
    },
    {
      testId: "russian",
      name: "Иван Петров",
      score: 2,
      total: 3,
      scoring: "correct",
      hoursAgo: 144,
      text: { 2: "е", 3: "" }
    },
    {
      testId: "russian",
      name: "Мария Козлова",
      score: 1,
      total: 3,
      scoring: "correct",
      hoursAgo: 96,
      text: { 2: "и", 3: "Безударные гласные" }
    },
    {
      testId: "russian",
      name: "Пётр Волков",
      score: 3,
      total: 3,
      scoring: "correct",
      hoursAgo: 72,
      text: { 2: "е", 3: "Всё легко" }
    },
    {
      testId: "russian",
      name: "Ольга Соколова",
      score: 2,
      total: 3,
      scoring: "correct",
      hoursAgo: 48,
      text: { 2: "е", 3: "Хочу больше слов" }
    },
    {
      testId: "russian",
      name: "Дмитрий Орлов",
      score: 0,
      total: 3,
      scoring: "correct",
      hoursAgo: 24,
      text: { 2: "и", 3: "Сложно" }
    },
    {
      testId: "russian",
      name: "Екатерина Лебедева",
      score: 3,
      total: 3,
      scoring: "correct",
      hoursAgo: 1,
      text: { 2: "е", 3: "Понятные задания" }
    }
  ]
};
