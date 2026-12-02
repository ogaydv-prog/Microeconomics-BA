/**
 * Единый движок РК-2 (Принципы экономики):
 * - Пароль доступа MICMC2BA
 * - Таймер обратного отсчёта 70 минут (единый на все 4 задания)
 * - Античитинг: запрет вставки + контроль ухода со вкладки (1-е предупреждение, 2-е — штраф/флаг)
 * - Встроенный калькулятор (чтобы не покидать вкладку)
 * - Скрытие баллов от студента при отправке
 */

const WEBHOOK_URL_MC2 = "https://script.google.com/macros/s/AKfycbxSt6wp-J5vQowpmvs7BIVsS_2oIW5G3GJzy4gOjDbxKOBemB4HWF7FU7KXA8PHoNIK/exec";
const MC2_ACCESS_CODE = "MICMC2BA";
const MC2_AUTH_KEY = "almau_micro_mc2_unlocked_v1";
const MC2_STORAGE_KEY = "almau_micro_mc2_state_v2";
const MC2_EXAM_DURATION_MS = 70 * 60 * 1000; // 70 минут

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

function getMC2State() {
  try {
    const raw = localStorage.getItem(MC2_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {}
  return {
    studentId: 1,
    studentName: STUDENTS_MC2[0].name,
    lockedStudent: false,
    startTime: null,
    tabLeaves: 0,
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

  if (st.tabLeaves > 0) reasons.push(`уход со вкладки (${st.tabLeaves}x)`);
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
 * Отправка результата БЕЗ показа набранных баллов студенту
 */
async function submitTaskResultMC2(taskKey, taskResultObj, statusEl) {
  const state = getMC2State();

  // Проверка не истекло ли время (с допуском +15 сек на задержку сети)
  if (state.startTime && (Date.now() - state.startTime > MC2_EXAM_DURATION_MS + 15000)) {
    statusEl.innerHTML = `<span class="text-red-400 font-bold">⛔ Время 70 минут истекло. Приём ответов закрыт.</span>`;
    return;
  }

  state.lockedStudent = true;
  state.tasks[taskKey] = {
    ...taskResultObj,
    tabLeaves: state.tabLeaves || 0,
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
    sel.innerHTML = STUDENTS_MC2.map(s =>
      `<option value="${s.id}" ${s.id === state.studentId ? 'selected' : ''}>Вариант №${s.id} — ${s.name}</option>`
    ).join('');
    if (state.lockedStudent) {
      sel.disabled = true;
      sel.title = "Вариант зафиксирован после начала выполнения";
    }
  }

  function refreshProgress() {
    const st = getMC2State();
    const done = Object.keys(st.tasks || {}).length;
    const badge = document.getElementById('global-progress-badge');
    // Показываем только количество сданных заданий, БЕЗ баллов!
    if (badge) badge.textContent = `Сдано: ${done}/4`;
  }
  refreshProgress();

  if (sel) {
    sel.addEventListener('change', () => {
      const st = getMC2State();
      if (st.lockedStudent) return;
      const id = Number(sel.value);
      const found = STUDENTS_MC2.find(s => s.id === id) || STUDENTS_MC2[0];
      st.studentId = found.id;
      st.studentName = found.name;
      saveMC2State(st);
      if (typeof onVariantChange === 'function') onVariantChange(found.id);
    });
  }

  if (typeof onVariantChange === 'function') onVariantChange(state.studentId);
  return refreshProgress;
}

/**
 * Живой таймер 70:00 + Античитинг ухода со вкладки + Встроенный калькулятор
 */
function initExamProctoringAndTools() {
  // 1. Таймер обратного отсчёта (ищет элемент #exam-timer)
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

  // 2. Античитинг: фиксация выхода со вкладки (1-е предупреждение, 2-е — критическое нарушение)
  let lastLeaveTs = 0;
  function handleTabLeave() {
    if (localStorage.getItem(MC2_AUTH_KEY) !== "1") return;
    const now = Date.now();
    if (now - lastLeaveTs < 1500) return; // анти-дребезг
    lastLeaveTs = now;

    const st = getMC2State();
    st.tabLeaves = (st.tabLeaves || 0) + 1;
    saveMC2State(st);

    showProctorWarning(st.tabLeaves);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) handleTabLeave();
  });

  function showProctorWarning(count) {
    let modal = document.getElementById('mc2-proctor-modal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'mc2-proctor-modal';
      modal.style.cssText = "position:fixed;inset:0;z-index:2147483646;background:rgba(9,13,22,0.92);display:flex;align-items:center;justify-content:center;padding:20px;font-family:system-ui,sans-serif;";
      document.body.appendChild(modal);
    }

    const isFirst = count === 1;
    modal.innerHTML = `
      <div style="max-width:420px;width:100%;background:#14171f;border:2px solid ${isFirst ? '#f59e0b' : '#ef4444'};border-radius:16px;padding:24px;text-align:center;color:#f8fafc;box-shadow:0 20px 50px rgba(0,0,0,0.7);">
        <div style="font-size:34px;margin-bottom:8px;">${isFirst ? '⚠️' : '🚨'}</div>
        <h3 style="margin:0 0 10px;font-size:18px;font-weight:800;color:${isFirst ? '#fbbf24' : '#f87171'};">
          ${isFirst ? 'ПРЕДУПРЕЖДЕНИЕ №1: Вы покинули окно экзамена!' : `НАРУШЕНИЕ РЕГЛАМЕНТА (Выход №${count})`}
        </h3>
        <p style="margin:0 0 16px;font-size:13.5px;line-height:1.5;color:#cbd5e1;">
          ${isFirst
            ? 'Во время РК-2 запрещено переключаться на другие вкладки и программы. Используйте встроенный калькулятор на странице. Повторный выход будет зафиксирован в ведомости преподавателя!'
            : 'Повторный выход со вкладки зафиксирован в журнале античитинга и будет передан преподавателю вместе с вашей работой.'}
        </p>
        <button onclick="document.getElementById('mc2-proctor-modal').remove()" style="width:100%;padding:11px;border:none;border-radius:10px;background:${isFirst ? '#f59e0b' : '#ef4444'};color:#090d16;font-weight:800;font-size:14px;cursor:pointer;">
          Вернуться к выполнению РК-2
        </button>
      </div>
    `;
  }

  // 3. Встроенный калькулятор (модальное окно поверх страницы)
  const calcBtn = document.getElementById('btn-open-calc');
  if (calcBtn) {
    calcBtn.addEventListener('click', toggleBuiltinCalculator);
  }

  startTimerLoop();
}

function toggleBuiltinCalculator() {
  let box = document.getElementById('mc2-calc-box');
  if (box) {
    box.remove();
    return;
  }
  box = document.createElement('div');
  box.id = 'mc2-calc-box';
  box.style.cssText = "position:fixed;bottom:20px;right:20px;z-index:99999;width:270px;background:#14171f;border:1px solid #38bdf8;border-radius:14px;padding:14px;box-shadow:0 16px 40px rgba(0,0,0,0.7);font-family:'JetBrains Mono',monospace;color:#f8fafc;";
  box.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font-size:12px;color:#38bdf8;font-weight:700;">
      <span>🧮 КАЛЬКУЛЯТОР РК-2</span>
      <button onclick="document.getElementById('mc2-calc-box').remove()" style="background:none;border:none;color:#94a3b8;font-size:16px;cursor:pointer;">✕</button>
    </div>
    <input id="mc2-calc-disp" type="text" readonly value="0" style="width:100%;box-sizing:border-box;background:#090d16;border:1px solid #334155;border-radius:8px;padding:8px 10px;text-align:right;font-size:18px;color:#34d399;margin-bottom:8px;" />
    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;" id="mc2-calc-keys">
      ${['C','(',')','/','7','8','9','*','4','5','6','-','1','2','3','+','0','.','⌫','='].map(k =>
        `<button data-k="${k}" style="padding:9px 0;border-radius:7px;border:1px solid #2a303d;background:${k==='='?'#38bdf8':k==='C'?'#7f1d1d':'#1e2430'};color:${k==='='?'#090d16':'#f8fafc'};font-weight:700;font-size:14px;cursor:pointer;">${k}</button>`
      ).join('')}
    </div>
  `;
  document.body.appendChild(box);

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

function enforceMC2Gate() {
  if (localStorage.getItem(MC2_AUTH_KEY) === "1") {
    initExamProctoringAndTools();
    return;
  }

  const prevOverflow = document.body ? document.body.style.overflow : "";
  if (document.body) document.body.style.overflow = "hidden";

  const gate = document.createElement("div");
  gate.id = "mc2-access-gate";
  gate.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:#090d16;display:flex;align-items:center;justify-content:center;padding:20px;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#f8fafc;";
  gate.innerHTML = `
    <div style="width:100%;max-width:380px;background:#111827;border:1px solid #334155;border-radius:16px;padding:28px 24px;box-shadow:0 24px 60px rgba(0,0,0,0.65);text-align:center;">
      <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#38bdf8;margin-bottom:8px;">Принципы экономики • РК-2</div>
      <h2 style="margin:0 0 8px;font-size:21px;font-weight:700;">Доступ к Рубежному контролю 2</h2>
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
      localStorage.setItem(MC2_AUTH_KEY, "1");
      const st = getMC2State();
      if (!st.startTime) {
        st.startTime = Date.now();
        saveMC2State(st);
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

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", enforceMC2Gate);
} else {
  enforceMC2Gate();
}
