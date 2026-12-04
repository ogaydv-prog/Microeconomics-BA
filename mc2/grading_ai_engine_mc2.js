/**
- Единый движок РК-2 (Микроэкономика):
- - Пароль доступа MICMC2BA при каждом новом открытии вкладки
- - Обязательный выбор студента из списка
- - Таймер обратного отсчёта 70 минут (единый на все 4 задания)
- - 3-ступенчатый античитинг ухода со вкладки (с игнорированием переходов между заданиями РК-2):
-   1-й раз -> предупреждение
-   2-й раз -> очистка текущих ответов
-   3-й раз -> блокировка ТОЛЬКО текущей сессии вкладки (не навсегда!).
-              При перезагрузке страницы (F5) или новом входе — заходит заново по паролю,
-              а отметка о 3 нарушениях и штраф -15 б. сохраняются для ведомости.
- - Перетаскиваемый встроенный калькулятор
- - Скрытие баллов от студента при отправке
 */

const WEBHOOK_URL_MC2 = "https://script.google.com/macros/s/AKfycbxSt6wp-J5vQowpmvs7BIVsS_2oIW5G3GJzy4gOjDbxKOBemB4HWF7FU7KXA8PHoNIK/exec";
const MC2_ACCESS_CODE = "MICMC2BA";
const MC2_SESSION_AUTH_KEY = "almau_micro_mc2_session_auth_v7";
const MC2_SESSION_LOCK_KEY = "almau_micro_mc2_session_lock_v7";
const MC2_STORAGE_KEY = "almau_micro_mc2_state_v7";
const MC2_EXAM_DURATION_MS = 70 * 60 * 1000; // 70 минут
const MC2_VIOLATION_PENALTY = 15; // Штраф 15 баллов при 3+ нарушениях

const MC2_INTERNAL_PAGES = new Set([
  "index_mc2.html",
  "task2_duopoly.html",
  "task3_regulation.html",
  "task4_mpl.html"
]);
let mc2InternalNavUntil = 0;

function markMC2InternalNavigation(href) {
  if (!href) return;
  const cleanFile = href.split("/").pop().split("?")[0].split("#")[0];
  if (MC2_INTERNAL_PAGES.has(cleanFile)) {
    mc2InternalNavUntil = Date.now() + 3000;
  }
}

document.addEventListener("click", (e) => {
  const link = e.target && e.target.closest ? e.target.closest("a[href]") : null;
  if (link) {
    markMC2InternalNavigation(link.getAttribute("href"));
  }
}, true);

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

// Очищаем хвосты старых постоянных блокировок из localStorage
(function clearLegacyLocks() {
  try {
    [
      'almau_micro_mc2_state_v2',
      'almau_micro_mc2_state_v3',
      'almau_micro_mc2_state_v4',
      'almau_micro_mc2_state_v5',
      'almau_micro_mc2_state_v6'
    ].forEach(k => localStorage.removeItem(k));
  } catch (e) {}
})();

function getMC2State() {
  try {
    const raw = localStorage.getItem(MC2_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {}
  return {
    studentId: 0,
    studentName: "",
    lockedStudent: false,
    startTime: null,
    tabLeaves: 0,
    penaltyAppliedTask: null,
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

function evaluateEssayMC2(essayText, expectedNumbers, keywordGroups, pasteCount) {
  const text = String(essayText || '').trim();
  const lower = text.toLowerCase();
  const words = countWords(text);
  const st = getMC2State();

  if (words === 0) {
    return { score: 0, words: 0, aiRisk: 'НЕТ ОТВЕТА', aiNotes: 'Текст отсутствует' };
  }

  let lengthScore = 0;
  if (words >= 28) lengthScore = 3;
  else if (words >= 20) lengthScore = 2;
  else if (words >= 10) lengthScore = 1;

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

  if ((st.tabLeaves || 0) >= 3) {
    reasons.push(`ШТРАФ -${MC2_VIOLATION_PENALTY} б. (${st.tabLeaves} выходов со вкладки)`);
  } else if (st.tabLeaves > 0) {
    reasons.push(`уход со вкладки (${st.tabLeaves}x)`);
  }
  if (pasteCount > 0) reasons.push(`вставка текста (${pasteCount}x)`);
  if (clicheCount >= 2 || (clicheCount >= 1 && hasLongDash)) reasons.push('клише нейросети');
  if (words >= 30 && numMatches === 0) reasons.push('нет цифр своего варианта');

  if (st.tabLeaves >= 2 || pasteCount > 0 || clicheCount >= 2) {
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
- Отправка результата БЕЗ показа набранных баллов студенту
 */
async function submitTaskResultMC2(taskKey, taskResultObj, statusEl) {
  const state = getMC2State();

  if (!state.studentId || state.studentId === 0) {
    statusEl.innerHTML = `<span class="text-red-400 font-bold">⚠ Сначала выберите свою фамилию в верхнем списке!</span>`;
    return;
  }

  if (state.startTime && (Date.now() - state.startTime > MC2_EXAM_DURATION_MS + 15000)) {
    statusEl.innerHTML = `<span class="text-red-400 font-bold">⛔ Время 70 минут истекло. Приём ответов закрыт.</span>`;
    return;
  }

  const hasThreeViolations = (state.tabLeaves || 0) >= 3;
  let finalScore = Number(taskResultObj.score || 0);
  let finalBreakdown = taskResultObj.breakdown || '';

  if (hasThreeViolations) {
    if (!state.penaltyAppliedTask || !state.tasks[state.penaltyAppliedTask]) {
      state.penaltyAppliedTask = taskKey;
    }
    if (state.penaltyAppliedTask === taskKey) {
      finalScore = Math.max(0, Math.round((finalScore - MC2_VIOLATION_PENALTY) * 10) / 10);
      finalBreakdown += ` | ШТРАФ -${MC2_VIOLATION_PENALTY} б. (${state.tabLeaves} выходов)`;
    } else {
      finalBreakdown += ` | Отметка: ${state.tabLeaves} выходов (штраф -${MC2_VIOLATION_PENALTY} учтён)`;
    }
  }

  state.lockedStudent = true;
  state.tasks[taskKey] = {
    ...taskResultObj,
    score: finalScore,
    breakdown: finalBreakdown,
    tabLeaves: state.tabLeaves || 0,
    penaltyApplied: hasThreeViolations ? MC2_VIOLATION_PENALTY : 0,
    submittedAt: new Date().toISOString()
  };
  saveMC2State(state);

  const sel = document.getElementById('student-select');
  if (sel) sel.disabled = true;

  const completedCount = Object.keys(state.tasks).length;

  if (!WEBHOOK_URL_MC2 || WEBHOOK_URL_MC2.includes('ВСТАВЬТЕ_СЮДА')) {
    statusEl.innerHTML = `<span class="text-emerald-400 font-bold">✓ Ответ сохранён локально.</span> Выполнено заданий: <b>${completedCount} из 4</b>.`;
    return;
  }

  statusEl.innerHTML = `<span class="text-sky-400">⏳ Отправка ответа в ведомость преподавателя...</span>`;
  try {
    await fetch(WEBHOOK_URL_MC2, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentId: state.studentId,
        studentName: state.studentName,
        variantId: state.studentId,
        tabLeaves: state.tabLeaves || 0,
        penaltyPoints: hasThreeViolations ? MC2_VIOLATION_PENALTY : 0,
        violationFlag: hasThreeViolations ? `3+ нарушений (-${MC2_VIOLATION_PENALTY} б.)` : 'OK',
        tasks: state.tasks
      })
    });
    statusEl.innerHTML = `<span class="text-emerald-400 font-bold">✓ Ответ принят и отправлен преподавателю!</span> Сдано заданий: <b>${completedCount} из 4</b>. Оценка скрыта до проверки преподавателем.`;
  } catch (err) {
    statusEl.innerHTML = `<span class="text-amber-400">⚠ Ответ сохранён в браузере, но сеть недоступна: ${err.message}</span>`;
  }
}

function initStudentSelector(onVariantChange) {
  const sel = document.getElementById('student-select');
  const state = getMC2State();
  if (sel) {
    const placeholder = `<option value="0" ${state.studentId === 0 ? 'selected' : ''} disabled>— Выберите свою фамилию —</option>`;
    const options = STUDENTS_MC2.map(s =>
      `<option value="${s.id}" ${s.id === state.studentId ? 'selected' : ''}>Вариант №${s.id} — ${s.name}</option>`
    ).join('');
    sel.innerHTML = placeholder + options;

    if (state.lockedStudent && state.studentId > 0) {
      sel.disabled = true;
      sel.title = "Вариант зафиксирован";
    }
  }

  function refreshProgress() {
    const st = getMC2State();
    const done = Object.keys(st.tasks || {}).length;
    const badge = document.getElementById('global-progress-badge');
    if (badge) badge.textContent = `Сдано: ${done}/4`;
  }
  refreshProgress();

  if (sel) {
    sel.addEventListener('change', () => {
      const st = getMC2State();
      if (st.lockedStudent) return;
      const id = Number(sel.value);
      const found = STUDENTS_MC2.find(s => s.id === id);
      if (!found) return;
      st.studentId = found.id;
      st.studentName = found.name;
      st.lockedStudent = true;
      saveMC2State(st);
      sel.disabled = true;
      if (typeof onVariantChange === 'function') onVariantChange(found.id);
    });
  }

  if (state.studentId > 0 && typeof onVariantChange === 'function') {
    onVariantChange(state.studentId);
  }
  return refreshProgress;
}

/**
- Очистка введённых ответов при нарушении
 */
function wipeStudentAnswersOnViolation(resetStudentChoice = false) {
  const st = getMC2State();
  st.tasks = {};
  st.penaltyAppliedTask = null;

  if (resetStudentChoice) {
    st.studentId = 0;
    st.studentName = "";
    st.lockedStudent = false;
  }
  saveMC2State(st);

  if (resetStudentChoice) {
    const sel = document.getElementById('student-select');
    if (sel) {
      sel.disabled = false;
      sel.value = "0";
    }
  }

  document.querySelectorAll('textarea').forEach(ta => {
    ta.value = '';
    ta.dispatchEvent(new Event('input'));
  });
  document.querySelectorAll('input[type="number"], input[type="text"]').forEach(inp => {
    if (inp.id !== 'mc2-calc-disp' && inp.id !== 'mc2-gate-input') {
      inp.value = '';
    }
  });
  document.querySelectorAll('input[type="range"]').forEach(sl => {
    sl.value = sl.min || 0;
    sl.dispatchEvent(new Event('input'));
  });
  document.querySelectorAll('[id^="status-"]').forEach(el => {
    el.innerHTML = `<span class="text-red-400 font-semibold">⚠ Предыдущие ответы сброшены из-за нарушения регламента.</span>`;
  });

  const badge = document.getElementById('global-progress-badge');
  if (badge) badge.textContent = 'Сдано: 0/4';
}

/**
- Временная блокировка текущей сессии на 3-м выходе со вкладки.
- НЕ привязывается к браузеру навсегда: при перезагрузке страницы или новом входе
- пользователь снова попадает на окно пароля и может зайти заново.
 */
function showTemporarySessionLock() {
  const existingModal = document.getElementById('mc2-proctor-modal');
  if (existingModal) existingModal.remove();

  wipeStudentAnswersOnViolation(true);
  sessionStorage.removeItem(MC2_SESSION_AUTH_KEY);
  sessionStorage.setItem(MC2_SESSION_LOCK_KEY, "1");

  const st = getMC2State();

  let lockOverlay = document.getElementById('mc2-session-lock');
  if (!lockOverlay) {
    lockOverlay = document.createElement('div');
    lockOverlay.id = 'mc2-session-lock';
    lockOverlay.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:#090d16;display:flex;align-items:center;justify-content:center;padding:24px;font-family:system-ui,sans-serif;color:#f8fafc;";
    document.documentElement.appendChild(lockOverlay);
  }

  lockOverlay.innerHTML = `
    <div style="max-width:460px;width:100%;background:#14171f;border:2px solid #ef4444;border-radius:18px;padding:30px 26px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,0.85);">
      <div style="font-size:44px;margin-bottom:10px;">⛔</div>
      <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#f87171;font-weight:700;margin-bottom:6px;">Микроэкономика • РК-2</div>
      <h2 style="margin:0 0 12px;font-size:21px;font-weight:800;color:#f87171;">ТЕКУЩАЯ ПОПЫТКА ЗАБЛОКИРОВАНА</h2>
      <p style="margin:0 0 14px;font-size:14px;line-height:1.55;color:#cbd5e1;">
        Зафиксировано <b>${st.tabLeaves} выходов</b> со страницы экзамена. Текущие ответы сброшены, в журнал внесена отметка о нарушении и штраф <b>−${MC2_VIOLATION_PENALTY} баллов</b>.
      </p>
      <p style="margin:0 0 18px;font-size:13px;line-height:1.45;color:#94a3b8;">
        Вы можете зайти на рубежный контроль заново по паролю, нажав кнопку ниже или обновив страницу.
      </p>
      <button id="mc2-restart-attempt-btn" type="button" style="width:100%;padding:12px;border:none;border-radius:10px;background:#38bdf8;color:#090d16;font-weight:800;font-size:14px;cursor:pointer;">
        Зайти на РК-2 заново
      </button>
    </div>
  `;

  document.getElementById('mc2-restart-attempt-btn').addEventListener('click', () => {
    sessionStorage.removeItem(MC2_SESSION_LOCK_KEY);
    lockOverlay.remove();
    renderMC2Gate(
      `⚠ В журнале зафиксировано ${st.tabLeaves} выходов со вкладки (штраф −${MC2_VIOLATION_PENALTY} баллов). Введите пароль, чтобы начать заново.`
    );
  });
}

let proctoringInitialized = false;

/**
- Живой таймер 70:00 + 3-ступенчатый античитинг + Перетаскиваемый калькулятор
 */
function initExamProctoringAndTools() {
  if (proctoringInitialized) return;
  proctoringInitialized = true;

  function startTimerLoop() {
    const timerEl = document.getElementById('exam-timer');
    if (!timerEl) return;

    const st = getMC2State();
    if (!st.startTime) {
      st.startTime = Date.now();
      saveMC2State(st);
    }

    function tick() {
      const current = getMC2State();
      const elapsed = Date.now() - (current.startTime || Date.now());
      const remaining = Math.max(0, MC2_EXAM_DURATION_MS - elapsed);

      const mins = Math.floor(remaining / 60000);
      const secs = Math.floor((remaining % 60000) / 1000);
      timerEl.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

      if (remaining <= 5 * 60 * 1000) {
        timerEl.style.color = '#f87171';
      } else if (remaining <= 15 * 60 * 1000) {
        timerEl.style.color = '#fbbf24';
      } else {
        timerEl.style.color = '#34d399';
      }

      if (remaining === 0) {
        document.querySelectorAll('button[id^="btn-submit"]').forEach(btn => {
          btn.disabled = true;
          btn.textContent = "Время вышло";
          btn.style.opacity = "0.5";
        });
      }
    }
    tick();
    setInterval(tick, 1000);
  }

  let lastLeaveTs = 0;
  function handleTabLeave() {
    if (Date.now() < mc2InternalNavUntil) return;
    if (sessionStorage.getItem(MC2_SESSION_AUTH_KEY) !== "1") return;
    if (sessionStorage.getItem(MC2_SESSION_LOCK_KEY) === "1") return;

    const now = Date.now();
    if (now - lastLeaveTs < 1500) return;
    lastLeaveTs = now;

    const st = getMC2State();
    st.tabLeaves = (st.tabLeaves || 0) + 1;
    saveMC2State(st);

    if (st.tabLeaves === 1) {
      showProctorWarning(1);
    } else if (st.tabLeaves === 2) {
      wipeStudentAnswersOnViolation(false);
      showProctorWarning(2);
    } else {
      showTemporarySessionLock();
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) handleTabLeave();
  });

  function showProctorWarning(step) {
    let modal = document.getElementById('mc2-proctor-modal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'mc2-proctor-modal';
      modal.style.cssText = "position:fixed;inset:0;z-index:2147483646;background:rgba(9,13,22,0.93);display:flex;align-items:center;justify-content:center;padding:20px;font-family:system-ui,sans-serif;";
      document.body.appendChild(modal);
    }

    const isFirst = step === 1;
    modal.innerHTML = `
      <div style="max-width:430px;width:100%;background:#14171f;border:2px solid ${isFirst ? '#f59e0b' : '#ef4444'};border-radius:16px;padding:24px;text-align:center;color:#f8fafc;box-shadow:0 20px 50px rgba(0,0,0,0.75);">
        <div style="font-size:36px;margin-bottom:8px;">${isFirst ? '⚠️' : '🚨'}</div>
        <h3 style="margin:0 0 10px;font-size:18px;font-weight:800;color:${isFirst ? '#fbbf24' : '#f87171'};">
          ${isFirst
            ? 'ПРЕДУПРЕЖДЕНИЕ №1: Вы покинули вкладку экзамена!'
            : 'ПРЕДУПРЕЖДЕНИЕ №2: ВСЕ ВВЕДЁННЫЕ ДАННЫЕ ОЧИЩЕНЫ!'}
        </h3>
        <p style="margin:0 0 16px;font-size:13.5px;line-height:1.5;color:#cbd5e1;">
          ${isFirst
            ? 'Во время РК-2 запрещено переключаться на другие вкладки и окна. Для расчётов используйте встроенный калькулятор (его можно свободно перетаскивать по экрану). <b>При повторном выходе все ваши ответы будут удалены!</b>'
            : `Вы повторно покинули страницу экзамена. Все введённые ранее расчёты и ответы удалены. <b>При 3-м выходе текущая попытка будет заблокирована с отметкой в журнале и штрафом −${MC2_VIOLATION_PENALTY} баллов!</b>`}
        </p>
        <button onclick="document.getElementById('mc2-proctor-modal').remove()" style="width:100%;padding:11px;border:none;border-radius:10px;background:${isFirst ? '#f59e0b' : '#ef4444'};color:#090d16;font-weight:800;font-size:14px;cursor:pointer;">
          Понятно, вернуться к заданиям
        </button>
      </div>
    `;
  }

  let calcBtn = document.getElementById('btn-open-calc');
  if (!calcBtn && document.body) {
    calcBtn = document.createElement('button');
    calcBtn.id = 'btn-open-calc';
    calcBtn.type = 'button';
    calcBtn.textContent = '🧮 Калькулятор';
    calcBtn.style.cssText = "position:fixed;bottom:18px;left:18px;z-index:99990;padding:9px 14px;border-radius:10px;border:1px solid rgba(56,189,248,0.5);background:#14171f;color:#38bdf8;font-family:system-ui,sans-serif;font-size:12px;font-weight:700;cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,0.6);";
    document.body.appendChild(calcBtn);
  }
  if (calcBtn) {
    calcBtn.addEventListener('click', toggleBuiltinCalculator);
  }

  startTimerLoop();
}

/**
- Встроенный перетаскиваемый калькулятор
 */
function toggleBuiltinCalculator() {
  let box = document.getElementById('mc2-calc-box');
  if (box) {
    box.remove();
    return;
  }
  box = document.createElement('div');
  box.id = 'mc2-calc-box';
  box.style.cssText = "position:fixed;top:90px;right:24px;z-index:99999;width:270px;background:#14171f;border:1px solid #38bdf8;border-radius:14px;padding:14px;box-shadow:0 16px 40px rgba(0,0,0,0.75);font-family:'JetBrains Mono',monospace;color:#f8fafc;user-select:none;";
  box.innerHTML = `
    <div id="mc2-calc-drag" title="Потяните, чтобы переместить" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;padding-bottom:6px;border-bottom:1px solid #262b36;font-size:12px;color:#38bdf8;font-weight:700;cursor:move;">
      <span>⠿ 🧮 КАЛЬКУЛЯТОР РК-2</span>
      <button id="mc2-calc-close" type="button" style="background:none;border:none;color:#94a3b8;font-size:16px;cursor:pointer;padding:0 4px;">✕</button>
    </div>
    <input id="mc2-calc-disp" type="text" readonly value="0" style="width:100%;box-sizing:border-box;background:#090d16;border:1px solid #334155;border-radius:8px;padding:8px 10px;text-align:right;font-size:18px;color:#34d399;margin-bottom:8px;" />
    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;" id="mc2-calc-keys">
      ${['C','(',')','/','7','8','9','*','4','5','6','-','1','2','3','+','0','.','⌫','='].map(k =>
        `<button type="button" data-k="${k}" style="padding:9px 0;border-radius:7px;border:1px solid #2a303d;background:${k==='='?'#38bdf8':k==='C'?'#7f1d1d':'#1e2430'};color:${k==='='?'#090d16':'#f8fafc'};font-weight:700;font-size:14px;cursor:pointer;">${k}</button>`
      ).join('')}
    </div>
  `;
  document.body.appendChild(box);

  document.getElementById('mc2-calc-close').addEventListener('click', () => box.remove());

  const dragHandle = document.getElementById('mc2-calc-drag');
  let isDragging = false;
  let offsetX = 0;
  let offsetY = 0;

  function startDrag(clientX, clientY) {
    isDragging = true;
    const rect = box.getBoundingClientRect();
    box.style.right = 'auto';
    box.style.bottom = 'auto';
    box.style.left = rect.left + 'px';
    box.style.top = rect.top + 'px';
    offsetX = clientX - rect.left;
    offsetY = clientY - rect.top;
  }

  function onDrag(clientX, clientY) {
    if (!isDragging) return;
    const maxX = window.innerWidth - box.offsetWidth - 8;
    const maxY = window.innerHeight - box.offsetHeight - 8;
    const nextX = Math.max(8, Math.min(maxX, clientX - offsetX));
    const nextY = Math.max(8, Math.min(maxY, clientY - offsetY));
    box.style.left = nextX + 'px';
    box.style.top = nextY + 'px';
  }

  dragHandle.addEventListener('mousedown', (e) => {
    if (e.target.id === 'mc2-calc-close') return;
    startDrag(e.clientX, e.clientY);
  });
  document.addEventListener('mousemove', (e) => onDrag(e.clientX, e.clientY));
  document.addEventListener('mouseup', () => { isDragging = false; });

  dragHandle.addEventListener('touchstart', (e) => {
    if (e.target.id === 'mc2-calc-close') return;
    const t = e.touches[0];
    startDrag(t.clientX, t.clientY);
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    if (!isDragging) return;
    const t = e.touches[0];
    onDrag(t.clientX, t.clientY);
  }, { passive: true });
  document.addEventListener('touchend', () => { isDragging = false; });

  const disp = document.getElementById('mc2-calc-disp');
  let expr = "";
  box.querySelectorAll('button[data-k]').forEach(b => {
    b.addEventListener('click', () => {
      const k = b.getAttribute('data-k');
      if (k === 'C') { expr = ""; disp.value = "0"; }
      else if (k === '⌫') { expr = expr.slice(0, -1); disp.value = expr || "0"; }
      else if (k === '=') {
        try {
          if (/^[0-9+\-*/().\s]+$/.test(expr)) {
            const res = Function('"use strict";return (' + expr + ')')();
            expr = String(Math.round(res * 10000) / 10000);
            disp.value = expr;
          }
        } catch (e) { disp.value = "Ошибка"; expr = ""; }
      } else {
        expr += k;
        disp.value = expr;
      }
    });
  });
}

function renderMC2Gate(warningNotice = "") {
  if (document.getElementById("mc2-access-gate")) return;

  const prevOverflow = document.body ? document.body.style.overflow : "";
  if (document.body) document.body.style.overflow = "hidden";

  const st = getMC2State();
  const autoNotice = !warningNotice && (st.tabLeaves || 0) >= 3
    ? `⚠ В журнале зафиксировано ${st.tabLeaves} выходов со вкладки (штраф −${MC2_VIOLATION_PENALTY} баллов). Введите пароль, чтобы зайти заново.`
    : warningNotice;

  const gate = document.createElement("div");
  gate.id = "mc2-access-gate";
  gate.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:#090d16;display:flex;align-items:center;justify-content:center;padding:20px;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#f8fafc;";
  gate.innerHTML = `
    <div style="width:100%;max-width:410px;background:#111827;border:1px solid ${autoNotice ? '#ef4444' : '#334155'};border-radius:16px;padding:28px 24px;box-shadow:0 24px 60px rgba(0,0,0,0.65);text-align:center;">
      <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#38bdf8;margin-bottom:8px;">Микроэкономика • РК-2</div>
      <h2 style="margin:0 0 8px;font-size:21px;font-weight:700;">Доступ к Рубежному контролю 2</h2>
      ${autoNotice ? `<div style="background:rgba(239,68,68,0.14);border:1px solid rgba(239,68,68,0.45);border-radius:10px;padding:10px;margin-bottom:14px;font-size:12.5px;line-height:1.45;color:#fca5a5;">${autoNotice}</div>` : ''}
      <p style="margin:0 0 18px;font-size:14px;line-height:1.45;color:#94a3b8;">Введите пароль доступа к модулю MC2. После входа запустится таймер 70 минут и контроль вкладок.</p>
      <input id="mc2-gate-input" type="password" autocomplete="off" placeholder="Введите пароль" style="width:100%;box-sizing:border-box;padding:12px 14px;border-radius:10px;border:1px solid #475569;background:#090d16;color:#f8fafc;font-size:16px;text-align:center;outline:none;margin-bottom:10px;" />
      <div id="mc2-gate-error" style="min-height:20px;font-size:13px;color:#f87171;margin-bottom:12px;"></div>
      <button id="mc2-gate-submit" type="button" style="width:100%;padding:12px;border:none;border-radius:10px;background:#38bdf8;color:#090d16;font-size:15px;font-weight:700;cursor:pointer;">Открыть РК-2</button>
    </div>
  `;
  document.documentElement.appendChild(gate);

  const input = document.getElementById("mc2-gate-input");
  const btn = document.getElementById("mc2-gate-submit");
  const err = document.getElementById("mc2-gate-error");

  function unlock() {
    const val = (input.value || "").trim().toUpperCase();
    if (val === MC2_ACCESS_CODE) {
      sessionStorage.setItem(MC2_SESSION_AUTH_KEY, "1");
      sessionStorage.removeItem(MC2_SESSION_LOCK_KEY);
      const currentSt = getMC2State();
      if (!currentSt.startTime) {
        currentSt.startTime = Date.now();
        saveMC2State(currentSt);
      }
      if (document.body) document.body.style.overflow = prevOverflow || "";
      gate.remove();
      initExamProctoringAndTools();
    } else {
      err.textContent = "Неверный пароль. Проверьте код доступа для РК-2.";
      input.value = "";
      input.focus();
    }
  }

  btn.addEventListener("click", unlock);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") unlock(); });
  setTimeout(() => input && input.focus(), 50);
}

function enforceMC2Gate() {
  // При новой загрузке страницы всегда сбрасываем сессионную блокировку и пускаем через пароль
  sessionStorage.removeItem(MC2_SESSION_LOCK_KEY);

  if (sessionStorage.getItem(MC2_SESSION_AUTH_KEY) === "1") {
    initExamProctoringAndTools();
    return;
  }
  renderMC2Gate();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", enforceMC2Gate);
} else {
  enforceMC2Gate();
}
