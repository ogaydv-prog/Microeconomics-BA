/**
 * Единый движок проверки заданий РК-2 (Принципы экономики):
 * - 19 фиксированных вариантов студентов
 * - Счётчик слов: рекомендовано 30–50 слов (без жёсткой блокировки при >50 слов)
 * - Анти-ИИ скоринг, проверка опоры на расчётные цифры варианта и логирование вставки
 * - Синхронизация прогресса между 4 заданиями в localStorage и отправка в Google Apps Script
 * - Защита входа на РК-2 по паролю
 */

const WEBHOOK_URL_MC2 = "https://script.google.com/macros/s/AKfycbxSt6wp-J5vQowpmvs7BIVsS_2oIW5G3GJzy4gOjDbxKOBemB4HWF7FU7KXA8PHoNIK/exec";

const STUDENTS_MC2 = [
  { id: 1, name: "Айболқызы Алиназ" },
  { id: 2, name: "Айткали Амир Русланулы" },
  { id: 3, name: "Амантай Әмина Бейбітқызы" },
  { id: 4, name: "Гуляев Никита Константинович" },
  { id: 5, name: "Ефремов Далир Игоревич" },
  { id: 6, name: "Жалпакова Ажар Бауыржановна" },
  { id: 7, name: "Казумов Руслан" },
  { id: 8, name: "Канатова Сауле Канатовна" },
  { id: 9, name: "Ким Екатерина Максимовна" },
  { id: 10, name: "Курбанов Игорь Сергеевич" },
  { id: 11, name: "Құдайберген Бақыт Нұрғалиұлы" },
  { id: 12, name: "Марат Жәнибек Досжанұлы" },
  { id: 13, name: "Мехтипур Альберт Мерабиевич" },
  { id: 14, name: "Рамазанова Аяла Амиржановна" },
  { id: 15, name: "Снесарев Даниил Сергеевич" },
  { id: 16, name: "Ткаченко Алина Евгеньевна" },
  { id: 17, name: "Тойбай Тоғжан Талғатқызы" },
  { id: 18, name: "Тухтамова Анель Романовна" },
  { id: 19, name: "Чаблина Карина Сергеевна" }
];

const MC2_STORAGE_KEY = 'almau_micro_mc2_state_v1';

function getMC2State() {
  try {
    const raw = localStorage.getItem(MC2_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {}
  return {
    studentId: 1,
    studentName: STUDENTS_MC2[0].name,
    startTime: Date.now(),
    tasks: {}
  };
}

function saveMC2State(state) {
  try {
    localStorage.setItem(MC2_STORAGE_KEY, JSON.stringify(state));
  } catch (e) {}
}

function countWords(text) {
  const cleaned = String(text || '').trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

/**
 * Обновляет индикатор счётчика слов (цель: 30–50 слов, без жёсткой блокировки сверху)
 */
function updateWordCounterUI(textareaEl, badgeEl) {
  const words = countWords(textareaEl.value);
  if (words < 30) {
    badgeEl.textContent = `${words} слов (минимум 30, цель 30–50)`;
    badgeEl.style.color = '#f87171';
    badgeEl.style.borderColor = 'rgba(248, 113, 113, 0.4)';
  } else if (words <= 50) {
    badgeEl.textContent = `${words} слов (оптимальный объём 30–50)`;
    badgeEl.style.color = '#34d399';
    badgeEl.style.borderColor = 'rgba(52, 211, 153, 0.4)';
  } else {
    badgeEl.textContent = `${words} слов (чуть длиннее 50 — засчитывается)`;
    badgeEl.style.color = '#fbbf24';
    badgeEl.style.borderColor = 'rgba(251, 191, 36, 0.4)';
  }
  return words;
}

/**
 * Оценка короткого эссе (30–50 слов) + детектор ИИ и списывания
 * Возвращает { score (0..10), words, aiRisk, aiNotes }
 */
function evaluateEssayMC2(essayText, expectedNumbers, keywordGroups, pasteCount) {
  const text = String(essayText || '').trim();
  const lower = text.toLowerCase();
  const words = countWords(text);

  if (words === 0) {
    return { score: 0, words: 0, aiRisk: 'НЕТ ОТВЕТА', aiNotes: 'Текст отсутствует' };
  }

  // 1. Балл за объём (до 3 баллов): от 30 слов — полный балл за объём
  let lengthScore = 0;
  if (words >= 28) lengthScore = 3;
  else if (words >= 20) lengthScore = 2;
  else if (words >= 10) lengthScore = 1;

  // 2. Опора на расчётные цифры из варианта (до 3.5 баллов)
  let numMatches = 0;
  const cleanTextNums = lower.replace(/,/g, '.');
  expectedNumbers.forEach(num => {
    const s1 = String(Math.round(num * 10) / 10);
    const s2 = String(Math.round(num));
    if (cleanTextNums.includes(s1) || (s2.length >= 2 && cleanTextNums.includes(s2))) {
      numMatches++;
    }
  });
  const numScore = expectedNumbers.length === 0
    ? 3.5
    : Math.min(3.5, (numMatches / Math.min(2, expectedNumbers.length)) * 3.5);

  // 3. Экономические понятия по теме (до 3.5 баллов)
  let kwHits = 0;
  keywordGroups.forEach(group => {
    if (group.some(stem => lower.includes(stem))) {
      kwHits++;
    }
  });
  const kwScore = keywordGroups.length === 0
    ? 3.5
    : Math.min(3.5, (kwHits / keywordGroups.length) * 3.5);

  const rawScore = Math.min(10, Math.round((lengthScore + numScore + kwScore) * 10) / 10);

  // 4. Детектор ИИ / копипаста (особенно точный для формата 30-50 слов)
  const aiCliches = [
    'таким образом,', 'можно сделать вывод', 'в заключение', 'следует отметить',
    'в современных условиях', 'рыночной экономики', 'данный анализ показывает',
    'является ключевым фактором', 'оптимизация данного показателя', 'необходимо подчеркнуть',
    'в контексте данного', 'с точки зрения экономической теории'
  ];
  let clicheCount = 0;
  aiCliches.forEach(c => { if (lower.includes(c)) clicheCount++; });

  const hasLongDash = text.includes('—') && words > 25;
  let riskLevel = 'НИЗКИЙ (Самостоятельно)';
  const reasons = [];

  if (pasteCount > 0) reasons.push(`вставка текста (${pasteCount}x)`);
  if (clicheCount >= 2 || (clicheCount >= 1 && hasLongDash)) reasons.push('клише нейросети');
  if (words >= 30 && numMatches === 0) reasons.push('нет цифр своего варианта');

  if (pasteCount > 0 || clicheCount >= 2) {
    riskLevel = `ВЫСОКИЙ (${reasons.join(', ')})`;
  } else if (reasons.length > 0) {
    riskLevel = `СРЕДНИЙ (${reasons.join(', ')})`;
  }

  return {
    score: rawScore,
    words,
    aiRisk: riskLevel,
    aiNotes: reasons.join('; ') || 'ОК'
  };
}

/**
 * Подключает защиту от вставки и живой счётчик слов к textarea
 */
function attachAntiCheatTextarea(textareaId, badgeId) {
  const ta = document.getElementById(textareaId);
  const badge = document.getElementById(badgeId);
  const tracker = { pasteCount: 0 };

  ta.addEventListener('paste', (e) => {
    tracker.pasteCount++;
    e.preventDefault();
    badge.textContent = '⚠ Вставка отключена — сформулируйте вывод своими словами (30–50 слов)';
    badge.style.color = '#fb7185';
  });

  ta.addEventListener('input', () => {
    updateWordCounterUI(ta, badge);
  });

  updateWordCounterUI(ta, badge);
  return tracker;
}

/**
 * Отправка итогового результата в Google Таблицу через Apps Script
 */
async function submitTaskResultMC2(taskKey, taskResultObj, statusEl) {
  const state = getMC2State();
  state.tasks[taskKey] = {
    ...taskResultObj,
    submittedAt: new Date().toISOString()
  };
  saveMC2State(state);

  const completedCount = Object.keys(state.tasks).length;
  const totalScore = ['task1', 'task2', 'task3', 'task4'].reduce((acc, k) => {
    return acc + (state.tasks[k] ? Number(state.tasks[k].score || 0) : 0);
  }, 0);

  if (!WEBHOOK_URL_MC2 || WEBHOOK_URL_MC2.includes('ВСТАВЬТЕ_СЮДА')) {
    statusEl.innerHTML = `<span class="text-emerald-400 font-bold">✓ Задание сохранено локально (${taskResultObj.score} / 25 б.).</span> Выполнено заданий: ${completedCount}/4 (сумма: ${totalScore.toFixed(1)} / 100). <span class="text-amber-400">Укажите URL Apps Script в grading_ai_engine_mc2.js для выгрузки в Google Таблицу.</span>`;
    return;
  }

  statusEl.innerHTML = `<span class="text-sky-400">⏳ Отправка результатов в ведомость преподавателя...</span>`;
  try {
    await fetch(WEBHOOK_URL_MC2, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentId: state.studentId,
        studentName: state.studentName,
        variantId: state.studentId,
        tasks: state.tasks
      })
    });
    statusEl.innerHTML = `<span class="text-emerald-400 font-bold">✓ Отправлено в Google Таблицу!</span> Балл за задание: <b>${taskResultObj.score} / 25</b>. Сдано заданий: <b>${completedCount} из 4</b> (текущая сумма: <b>${totalScore.toFixed(1)} / 100</b>).`;
  } catch (err) {
    statusEl.innerHTML = `<span class="text-amber-400">⚠ Сохранено в браузере (${taskResultObj.score} / 25), но сеть недоступна: ${err.message}</span>`;
  }
}

function initStudentSelector(onVariantChange) {
  const sel = document.getElementById('student-select');
  const state = getMC2State();
  if (sel) {
    sel.innerHTML = STUDENTS_MC2.map(s =>
      `<option value="${s.id}" ${s.id === state.studentId ? 'selected' : ''}>Вариант №${s.id} — ${s.name}</option>`
    ).join('');
  }

  function refreshProgress() {
    const st = getMC2State();
    const done = Object.keys(st.tasks || {}).length;
    const sum = ['task1', 'task2', 'task3', 'task4'].reduce((acc, k) => {
      return acc + (st.tasks[k] ? Number(st.tasks[k].score || 0) : 0);
    }, 0);
    const badge = document.getElementById('global-progress-badge');
    if (badge) badge.textContent = `Сдано: ${done}/4 (${sum.toFixed(1)} б.)`;
  }
  refreshProgress();

  if (sel) {
    sel.addEventListener('change', () => {
      const id = Number(sel.value);
      const found = STUDENTS_MC2.find(s => s.id === id) || STUDENTS_MC2[0];
      const st = getMC2State();
      st.studentId = found.id;
      st.studentName = found.name;
      saveMC2State(st);
      if (typeof onVariantChange === 'function') onVariantChange(found.id);
    });
  }

  if (typeof onVariantChange === 'function') onVariantChange(state.studentId);
  return refreshProgress;
}

const MC2_ACCESS_CODE = "MICMC2BA";
const MC2_AUTH_KEY = "almau_micro_mc2_unlocked_v1";

function enforceMC2Gate() {
  if (localStorage.getItem(MC2_AUTH_KEY) === "1") return;

  const prevOverflow = document.body ? document.body.style.overflow : "";
  if (document.body) document.body.style.overflow = "hidden";

  const gate = document.createElement("div");
  gate.id = "mc2-access-gate";
  gate.style.cssText = [
    "position:fixed",
    "inset:0",
    "z-index:2147483647",
    "background:#090d16",
    "display:flex",
    "align-items:center",
    "justify-content:center",
    "padding:20px",
    "font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif",
    "color:#f8fafc"
  ].join(";");

  gate.innerHTML = `
    <div style="width:100%;max-width:380px;background:#111827;border:1px solid #334155;border-radius:16px;padding:28px 24px;box-shadow:0 24px 60px rgba(0,0,0,0.65);text-align:center;">
      <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#38bdf8;margin-bottom:8px;">Принципы экономики • РК-2</div>
      <h2 style="margin:0 0 8px;font-size:21px;font-weight:700;">Доступ к Рубежному контролю 2</h2>
      <p style="margin:0 0 18px;font-size:14px;line-height:1.45;color:#94a3b8;">Введите пароль доступа к модулю MC2, чтобы открыть задания.</p>
      <input
        id="mc2-gate-input"
        type="password"
        autocomplete="off"
        placeholder="Введите пароль"
        style="width:100%;box-sizing:border-box;padding:12px 14px;border-radius:10px;border:1px solid #475569;background:#090d16;color:#f8fafc;font-size:16px;text-align:center;outline:none;margin-bottom:10px;"
      />
      <div id="mc2-gate-error" style="min-height:20px;font-size:13px;color:#f87171;margin-bottom:12px;"></div>
      <button
        id="mc2-gate-submit"
        type="button"
        style="width:100%;padding:12px;border:none;border-radius:10px;background:#38bdf8;color:#090d16;font-size:15px;font-weight:700;cursor:pointer;"
      >Открыть РК-2</button>
    </div>
  `;

  document.documentElement.appendChild(gate);

  const input = document.getElementById("mc2-gate-input");
  const btn = document.getElementById("mc2-gate-submit");
  const err = document.getElementById("mc2-gate-error");

  function unlock() {
    const val = (input.value || "").trim().toUpperCase();
    if (val === MC2_ACCESS_CODE) {
      localStorage.setItem(MC2_AUTH_KEY, "1");
      if (document.body) document.body.style.overflow = prevOverflow || "";
      gate.remove();
    } else {
      err.textContent = "Неверный пароль. Проверьте код доступа для РК-2.";
      input.value = "";
      input.focus();
    }
  }

  btn.addEventListener("click", unlock);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") unlock();
  });

  setTimeout(() => input && input.focus(), 50);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", enforceMC2Gate);
} else {
  enforceMC2Gate();
}
