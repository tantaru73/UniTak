import { addDays, dateKey, daysInMonth, fromKey } from './dates.js';
import { applyClassColor, calculatePeriodTimes, classRoom, createRepository, defaultSlotColor, eventTypeFor, initialData, itemColor, removeEventType, removeRecord, storageKey, taskCompletion, taskVisibility } from './store.js';
import { colorChoice, editorView, eventTypeFormView, eventTypeLabel, eventTypeListView, periodEditorView, recordTypes } from './forms.js';
import { calendarPage, home, nav, sidebar, taskFilters, taskResults, tasksPage, timetablePage, topbar } from './views.js';

const repository = createRepository({
  getItem: key => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value),
});
const main = document.querySelector('#main');
const editor = document.querySelector('#editor');
const toast = document.querySelector('#toast');
const aside = document.querySelector('#sidebar');
const top = document.querySelector('#topbar');
const shade = document.querySelector('#menu-shade');
const mobile = matchMedia('(max-width: 840px)');
let menuOpen = false;
let query = '';
let activeEditor;
let opener;
let backdropPointerDown = false;
let toastTimer;
let refreshTimer;
let refreshAt;
let data;

try {
  data = repository.load();
  if (!window.localStorage.getItem(storageKey)) repository.save(data);
} catch {
  data = initialData();
  notify('保存データを利用できません。このブラウザーの保存設定を確認してください。');
}

function isDateKey(key) {
  return /^\d{4}-\d{2}-\d{2}$/.test(key) && dateKey(fromKey(key)) === key;
}

function route() {
  const [key, value = ''] = location.hash.slice(1).split('/');
  return { page: Object.hasOwn(nav, key) ? key : 'home', value };
}

function render() {
  const { page, value } = route();
  const timetableScroll = main.querySelector('.timetable-scroll')?.scrollLeft;
  const now = new Date();
  const today = dateKey(now);
  const { tasks, nextExpiry } = taskVisibility(data.tasks, now.getTime());
  const visibleData = { ...data, tasks };
  document.title = `${nav[page][0]} | UniTak`;
  aside.innerHTML = sidebar(page);
  top.innerHTML = topbar(page, today, menuOpen);
  switch (page) {
    case 'tasks': main.innerHTML = tasksPage(visibleData, today, Object.hasOwn(taskFilters, value) ? value : 'all', query); break;
    case 'calendar': {
      const day = isDateKey(value) ? value : today;
      main.innerHTML = calendarPage(visibleData, fromKey(day), day, today);
      break;
    }
    case 'timetable':
      main.innerHTML = timetablePage(data, now);
      if (timetableScroll) main.querySelector('.timetable-scroll').scrollLeft = timetableScroll;
      break;
    default: main.innerHTML = home(visibleData, now);
  }
  syncMenu();
  window.clearTimeout(refreshTimer);
  refreshAt = Math.min(nextExpiry, addDays(now, 1).getTime());
  refreshTimer = window.setTimeout(render, Math.max(1, refreshAt - Date.now()));
}

function notify(message) {
  window.clearTimeout(toastTimer);
  toast.textContent = message;
  toast.classList.add('visible');
  toastTimer = window.setTimeout(() => toast.classList.remove('visible'), 4200);
}

function syncMenu() {
  aside.classList.toggle('open', menuOpen);
  aside.inert = mobile.matches && !menuOpen;
  shade.hidden = !menuOpen;
  top.querySelector('.menu-toggle')?.setAttribute('aria-expanded', String(menuOpen));
}

function setMenu(open, restore = false) {
  menuOpen = open;
  syncMenu();
  if (open) aside.querySelector('.nav-link.active, .brand')?.focus();
  if (restore) top.querySelector('.menu-toggle')?.focus();
}

function errorAt(id, message) {
  const area = document.getElementById(id);
  if (!area) return notify(message);
  area.hidden = false;
  area.textContent = message;
}

// 書き込み時に最新のデータを読み、別タブで追加した内容もできるだけ維持する。
function commit(change, errorId) {
  try {
    const latest = repository.load();
    const issue = change(latest);
    if (issue) {
      errorAt(errorId, issue);
      return false;
    }
    repository.save(latest);
    data = latest;
    return true;
  } catch {
    errorAt(errorId, '保存できませんでした。ブラウザーの保存設定や空き容量を確認してください。');
    return false;
  }
}

function openEditor(kind, trigger, editing) {
  const { collection } = recordTypes[kind];
  const now = new Date();
  const today = dateKey(now);
  const { value } = route();
  const visibleToday = data.settings.weekends || (now.getDay() > 0 && now.getDay() < 6);
  const weekday = Number(trigger.dataset.day ?? (visibleToday ? now.getDay() : 1));
  const freePeriod = data.settings.periodTimes.findIndex((_, index) => !data.slots.some(slot => slot.weekday === weekday && slot.period === index + 1)) + 1;
  const defaults = {
    task: { due: today },
    event: { date: isDateKey(value) ? value : today },
    slot: { weekday, period: Number(trigger.dataset.period ?? (freePeriod || 1)) },
  };
  const record = editing ? data[collection].find(item => item.id === trigger.dataset.id) : defaults[kind];
  if (!record) return notify('対象のデータが見つかりません。');
  activeEditor = { kind, record, slotColorChanged: false, slotRoomChanged: false };
  showEditor(trigger, editorView(kind, record, data, now));
  editor.querySelector('form input')?.focus();
}

function showEditor(trigger, markup) {
  opener = { ...trigger.dataset };
  editor.setAttribute('aria-labelledby', 'dialog-title');
  editor.innerHTML = markup;
  editor.showModal();
}

function restoreFocus(descriptor) {
  if (!descriptor?.action) return main.focus({ preventScroll: true });
  const candidates = document.querySelectorAll('.workspace [data-action]');
  const target = [...candidates].find(candidate => Object.entries(descriptor).every(([key, val]) => candidate.dataset[key] === val));
  (target || main).focus({ preventScroll: true });
}

function saveRecord(form) {
  const { kind, record, slotColorChanged, slotRoomChanged } = activeEditor;
  const { collection, fields, label } = recordTypes[kind];
  const formData = new FormData(form);
  const entry = Object.fromEntries(fields.map(field => [field, String(formData.get(field) ?? '').trim()]));
  if (!(entry.title || entry.name)) return errorAt('form-error', `${label}名を入力してください。`);
  if ((kind === 'task' && !isDateKey(entry.due)) || (kind === 'event' && !isDateKey(entry.date))) return errorAt('form-error', '日付を確認してください。');
  if (kind === 'slot') {
    const color = itemColor(entry.color);
    entry.color = color === defaultSlotColor ? '' : color;
    entry.weekday = Number(entry.weekday);
    entry.period = Number(entry.period);
    if (!Number.isInteger(entry.weekday) || entry.weekday < 0 || entry.weekday > 6 || !data.settings.periodTimes[entry.period - 1]) return errorAt('form-error', '曜日と時限を選択してください。');
  }

  const saved = commit(latest => {
    const index = latest[collection].findIndex(item => item.id === record.id);
    if (record.id && index < 0) return 'このデータは既に削除されています。';
    if (kind === 'event') entry.type = eventTypeFor(latest.eventTypes, entry.type).id;
    if (kind === 'slot' && latest.slots.some(slot => slot.id !== record.id && slot.weekday === entry.weekday && slot.period === entry.period)) return 'この曜日・時限には既に授業が登録されています。';
    const previous = latest[collection][index];
    const updated = { ...(kind === 'slot' ? previous : {}), ...entry, id: record.id || crypto.randomUUID() };
    if (kind === 'slot') {
      updated.color = applyClassColor(latest.slots, entry, previous, slotColorChanged);
      if (!record.id && !slotRoomChanged) updated.room = classRoom(latest.slots, entry.name);
    }
    if (kind === 'task') Object.assign(updated, taskCompletion(previous, formData.has('done')));
    if (index < 0) latest[collection].push(updated);
    else latest[collection][index] = updated;
    if (kind === 'slot' && (entry.weekday === 0 || entry.weekday === 6)) latest.settings.weekends = true;
  }, 'form-error');
  if (!saved) return;
  editor.close();
  if (kind === 'event' && route().page === 'calendar') {
    location.hash = `calendar/${entry.date}`;
  }
  render();
  notify(`${label}を${record.id ? '保存' : '追加'}しました。`);
}

function showEventTypeList(editing = false) {
  const screen = editor.querySelector('#event-type-screen');
  const selectedId = editor.querySelector('#record-form').elements.namedItem('type').value;
  screen.dataset.editing = String(editing);
  screen.innerHTML = eventTypeListView(data.eventTypes, selectedId, editing);
  editor.querySelector('#editor-fields').hidden = true;
  screen.hidden = false;
  editor.setAttribute('aria-labelledby', 'event-type-title');
  editor.scrollTop = 0;
  screen.querySelector('#event-type-title').focus({ preventScroll: true });
}

function showEventTypeEditor(id) {
  const screen = editor.querySelector('#event-type-screen');
  const type = data.eventTypes.find(item => item.id === id);
  screen.innerHTML = eventTypeFormView(type, data);
  editor.scrollTop = 0;
  screen.querySelector('[name="eventTypeName"]').focus({ preventScroll: true });
}

function setEventType(id) {
  const type = eventTypeFor(data.eventTypes, id);
  editor.querySelector('#record-form').elements.namedItem('type').value = type.id;
  editor.querySelector('#event-type-value').innerHTML = eventTypeLabel(type);
}

function backFromEventTypes() {
  const screen = editor.querySelector('#event-type-screen');
  if (screen.dataset.editing === 'true' || screen.querySelector('#event-type-form')) return showEventTypeList();
  screen.hidden = true;
  screen.replaceChildren();
  editor.querySelector('#editor-fields').hidden = false;
  editor.setAttribute('aria-labelledby', 'dialog-title');
  editor.querySelector('[data-action="open-event-types"]').focus();
}

function saveEventType(form) {
  const name = form.elements.namedItem('eventTypeName').value.trim();
  const color = itemColor(form.elements.namedItem('color').value);
  if (!name || name.length > 24) return errorAt('event-type-error', '種類の名前を1〜24文字で入力してください。');
  if (!color) return errorAt('event-type-error', '表示色を選択してください。');
  const editedId = form.dataset.typeId;
  const id = editedId || crypto.randomUUID();
  if (!commit(latest => {
    const index = latest.eventTypes.findIndex(type => type.id === id);
    if (editedId && index < 0) return 'この種類が見つかりません。';
    if (latest.eventTypes.some(type => type.id !== id && type.name === name)) return '同じ名前の種類がすでにあります。';
    const type = { id, name, color };
    if (index < 0) latest.eventTypes.push(type);
    else latest.eventTypes[index] = type;
  }, 'event-type-error')) return;

  const currentId = editor.querySelector('#record-form').elements.namedItem('type').value;
  setEventType(editedId ? currentId : id);
  showEventTypeList();
  render();
}

function deleteEventType(form) {
  const id = form.dataset.typeId;
  if (!commit(latest => {
    if (!removeEventType(latest, id)) return 'この種類は既に削除されています。';
  }, 'event-type-error')) return;
  const currentId = editor.querySelector('#record-form').elements.namedItem('type').value;
  setEventType(currentId);
  showEventTypeList();
  render();
  notify('予定の種類を削除しました。');
}

function addCustomColor(form, scope) {
  const input = form.elements.namedItem(`${scope}CustomColor`);
  const color = itemColor(input.value);
  const errorId = `${scope}-color-error`;
  if (!color) return errorAt(errorId, '追加する色を選択してください。');
  if (scope === 'slot' && !data.settings.classColors.includes(color) && !commit(latest => {
    if (!latest.settings.classColors.includes(color)) latest.settings.classColors.push(color);
  }, errorId)) return;

  const palette = input.closest('fieldset').querySelector('.color-options');
  let selected = [...palette.querySelectorAll('input')].find(radio => radio.value === color);
  if (!selected) {
    palette.insertAdjacentHTML('beforeend', colorChoice(color, color.toUpperCase()));
    selected = palette.lastElementChild.querySelector('input');
  }
  selected.checked = true;
  if (scope === 'slot') activeEditor.slotColorChanged = true;
  document.getElementById(errorId).hidden = true;
  input.closest('details').open = false;
  selected.focus();
}

function syncSlotDefaults(form) {
  const { record, slotColorChanged, slotRoomChanged } = activeEditor;
  const { elements } = form;
  const name = elements.namedItem('name').value.trim();
  if (!slotColorChanged) {
    const existing = record.name === name ? record : data.slots.find(slot => slot.name === name);
    elements.namedItem('color').value = itemColor((existing || record).color) || defaultSlotColor;
  }
  if (!record.id && !slotRoomChanged) elements.namedItem('room').value = classRoom(data.slots, name);
}

function setClassNameOptions(picker, open, query = '') {
  const list = picker.querySelector('.class-name-options');
  const term = query.trim().toLocaleLowerCase('ja');
  const matches = [];
  for (const option of list.children) {
    const button = option.firstElementChild;
    option.hidden = !button.dataset.name.toLocaleLowerCase('ja').includes(term);
    if (!option.hidden) matches.push(button);
  }
  list.hidden = !open || !matches.length;
  picker.querySelector('[data-action="toggle-class-names"]').setAttribute('aria-expanded', String(!list.hidden));
  return matches;
}

function readPeriodRules(form) {
  const { elements } = form;
  return {
    start: elements.namedItem('start').value,
    duration: elements.namedItem('duration').valueAsNumber,
    breakMinutes: elements.namedItem('breakMinutes').valueAsNumber,
    lunchMinutes: elements.namedItem('lunchMinutes').valueAsNumber,
    lunchAfter: Number(elements.namedItem('lunchAfter').value),
  };
}

function savePeriodTimes(form) {
  const periodRules = readPeriodRules(form);
  const schedule = calculatePeriodTimes(periodRules);
  if (schedule.error) return errorAt('form-error', schedule.error);
  if (!commit(latest => {
    latest.settings.periodRules = periodRules;
    latest.settings.periodTimes = schedule.times;
  }, 'form-error')) return;
  editor.close();
  render();
  notify('時限の時刻を保存しました。');
}

function confirmDelete(show) {
  editor.querySelector('#editor-fields').hidden = show;
  editor.querySelector('#delete-confirm').hidden = !show;
  editor.setAttribute('aria-labelledby', show ? 'delete-title' : 'dialog-title');
  editor.querySelector(`[data-action="${show ? 'back-delete' : 'ask-delete'}"]`)?.focus();
}

function deleteRecord(kind, id, errorId) {
  const { collection, label } = recordTypes[kind];
  if (!commit(latest => removeRecord(latest, collection, id), errorId)) return;
  const wasOpen = editor.open;
  if (wasOpen) editor.close();
  render();
  if (!wasOpen) main.focus({ preventScroll: true });
  notify(`${label}を削除しました。`);
}

function toggleTask(id, descriptor) {
  let done;
  const saved = commit(latest => {
    const task = latest.tasks.find(item => item.id === id);
    if (!task) return 'この課題は既に削除されています。';
    done = !task.done;
    Object.assign(task, taskCompletion(task, done));
  });
  if (!saved) return;
  render();
  restoreFocus(descriptor);
  notify(done ? '課題を完了にしました。' : '課題を未完了に戻しました。');
}

function updateCalendar(value) {
  location.hash = `calendar/${value}`;
}

function syncTaskDueOptions(input) {
  for (const button of input.form.querySelectorAll('[data-action="set-task-due"]')) {
    button.setAttribute('aria-pressed', String(button.dataset.date === input.value));
  }
}

function syncTaskDueParts(input) {
  const { dueYear, dueMonth, dueDay } = input.form.elements;
  const [year = '', month = '', day = ''] = input.value.split('-');
  dueYear.value = year;
  dueMonth.value = month;
  dueDay.max = year && month ? daysInMonth(Number(year), Number(month)) : 31;
  dueDay.value = day;
  syncTaskDueOptions(input);
}

function syncTaskDueDate(control) {
  const { due, dueYear, dueMonth, dueDay } = control.form.elements;
  const year = dueYear.valueAsNumber;
  const month = dueMonth.valueAsNumber;
  if (dueYear.validity.valid && dueMonth.validity.valid) {
    const lastDay = daysInMonth(year, month);
    dueDay.max = lastDay;
    if (control !== dueDay && dueDay.valueAsNumber > lastDay) dueDay.value = lastDay;
  }
  const valid = [dueYear, dueMonth, dueDay].every(input => input.validity.valid);
  due.value = valid ? dateKey(new Date(year, month - 1, dueDay.valueAsNumber)) : '';
  syncTaskDueOptions(due);
}

document.addEventListener('click', event => {
  if (event.target.closest('.skip-link')) {
    event.preventDefault();
    main.focus();
    return;
  }
  if (event.target.closest('.sidebar a') && menuOpen) setMenu(false, true);
  const picker = editor.querySelector('.class-name-picker');
  if (picker && !picker.contains(event.target)) setClassNameOptions(picker, false);
  if (event.target.id === 'slot-name') setClassNameOptions(picker, true, event.target.value);
  const trigger = event.target.closest('[data-action]');
  if (!trigger) return;
  const { action, id, date } = trigger.dataset;
  if (action === 'edit-period-times') {
    showEditor(trigger, periodEditorView(data.settings));
    return;
  }
  if (action.startsWith('new-') || action.startsWith('edit-')) {
    openEditor(action.slice(action.indexOf('-') + 1), trigger, action.startsWith('edit-'));
    return;
  }
  if (['prior-month', 'next-month'].includes(action)) {
    const day = isDateKey(route().value) ? fromKey(route().value) : new Date();
    const offset = action === 'prior-month' ? -1 : 1;
    const next = new Date(day.getFullYear(), day.getMonth() + offset, 1);
    if (next.getFullYear() >= 1900 && next.getFullYear() <= 9999) updateCalendar(dateKey(next));
    return;
  }
  switch (action) {
    case 'menu': setMenu(!menuOpen, menuOpen); break;
    case 'close-editor': editor.close(); break;
    case 'ask-delete': confirmDelete(true); break;
    case 'back-delete': confirmDelete(false); break;
    case 'delete-task': deleteRecord('task', id); break;
    case 'delete-record': {
      const { kind, record } = activeEditor;
      deleteRecord(kind, record.id, kind === 'task' ? 'form-error' : 'delete-error');
      break;
    }
    case 'open-event-types': showEventTypeList(); break;
    case 'manage-event-types': showEventTypeList(true); break;
    case 'choose-event-type':
      setEventType(id);
      backFromEventTypes();
      break;
    case 'back-event-type': backFromEventTypes(); break;
    case 'add-event-type': showEventTypeEditor(); break;
    case 'configure-event-type': showEventTypeEditor(id); break;
    case 'delete-event-type': deleteEventType(trigger.form); break;
    case 'add-event-type-color': addCustomColor(trigger.form, 'event-type'); break;
    case 'add-slot-color': addCustomColor(trigger.form, 'slot'); break;
    case 'toggle-class-names': setClassNameOptions(picker, trigger.getAttribute('aria-expanded') !== 'true'); break;
    case 'choose-class-name': {
      const input = trigger.form.elements.namedItem('name');
      input.value = trigger.dataset.name;
      setClassNameOptions(picker, false);
      syncSlotDefaults(trigger.form);
      input.focus();
      break;
    }
    case 'toggle-task': toggleTask(id, trigger.dataset); break;
    case 'set-task-due': {
      const input = trigger.form.elements.namedItem('due');
      input.value = date;
      syncTaskDueParts(input);
      break;
    }
    case 'today': updateCalendar(dateKey()); break;
    case 'select-day': updateCalendar(date); break;
  }
});

editor.addEventListener('wheel', event => {
  const control = event.target;
  if (document.activeElement !== control || !control.matches('.task-due-parts input') || !event.deltaY || event.ctrlKey) return;
  event.preventDefault();
  control.stepUp(event.deltaY < 0 ? 1 : -1);
  syncTaskDueDate(control);
}, { passive: false });

editor.addEventListener('keydown', event => {
  const picker = event.target.closest('.class-name-picker');
  if (!picker || event.isComposing) return;
  const list = picker.querySelector('.class-name-options');
  const input = picker.querySelector('input');
  if (event.key === 'Escape' && !list.hidden) {
    event.preventDefault();
    setClassNameOptions(picker, false);
    input.focus();
  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    const matches = list.hidden
      ? setClassNameOptions(picker, true, event.target === input ? input.value : '')
      : [...list.querySelectorAll('li:not([hidden]) button')];
    const current = matches.indexOf(event.target);
    const next = event.key === 'ArrowDown' ? matches[current + 1] : matches[current < 0 ? matches.length - 1 : current - 1];
    if (next) {
      event.preventDefault();
      next.focus();
    }
  }
});

editor.addEventListener('focusout', event => {
  const picker = event.target.closest('.class-name-picker');
  if (picker && event.relatedTarget && !picker.contains(event.relatedTarget)) setClassNameOptions(picker, false);
});

function isEditorBackdrop(event) {
  if (!editor.open || event.target !== editor) return false;
  const { left, right, top, bottom } = editor.getBoundingClientRect();
  return event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom;
}

// ダイアログの中から外にドラッグした場合は閉じない。
editor.addEventListener('pointerdown', event => {
  backdropPointerDown = event.isPrimary && event.button === 0 && isEditorBackdrop(event);
});
editor.addEventListener('pointercancel', () => { backdropPointerDown = false; });
editor.addEventListener('click', event => {
  const dismiss = backdropPointerDown && isEditorBackdrop(event);
  backdropPointerDown = false;
  if (dismiss) editor.close();
});

shade.addEventListener('click', () => setMenu(false, true));
mobile.addEventListener('change', () => setMenu(false));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menuOpen) setMenu(false, true);
});

editor.addEventListener('cancel', event => {
  if (editor.querySelector('#event-type-screen:not([hidden])')) {
    event.preventDefault();
    backFromEventTypes();
    return;
  }
  if (!editor.querySelector('#editor-fields') || editor.querySelector('#delete-confirm')?.hidden !== false) return;
  event.preventDefault();
  confirmDelete(false);
});
editor.addEventListener('close', () => {
  if (editor.open) return;
  backdropPointerDown = false;
  activeEditor = undefined;
  restoreFocus(opener);
  opener = undefined;
});

document.addEventListener('submit', event => {
  const form = event.target;
  if (form.id === 'record-form') {
    event.preventDefault();
    saveRecord(form);
  } else if (form.id === 'event-type-form') {
    event.preventDefault();
    saveEventType(form);
  } else if (form.id === 'period-form') {
    event.preventDefault();
    savePeriodTimes(form);
  }
});

document.addEventListener('change', event => {
  const control = event.target;
  if (activeEditor?.kind === 'slot' && control.form?.id === 'record-form') {
    if (control.name === 'name') {
      syncSlotDefaults(control.form);
    } else if (control.name === 'color') {
      activeEditor.slotColorChanged = true;
    }
    return;
  }
  const checkbox = event.target;
  if (checkbox.id !== 'timetable-weekends') return;
  if (!commit(latest => { latest.settings.weekends = checkbox.checked; })) {
    checkbox.checked = data.settings.weekends;
    return;
  }
  render();
  document.getElementById(checkbox.id)?.focus({ preventScroll: true });
});

document.addEventListener('input', event => {
  const control = event.target;
  if (control.name === 'due' && control.form?.id === 'record-form') {
    syncTaskDueParts(control);
    return;
  }
  if (control.matches('.task-due-parts input')) {
    syncTaskDueDate(control);
    return;
  }
  if (activeEditor?.kind === 'slot' && control.form?.id === 'record-form') {
    if (control.name === 'name') {
      const picker = control.closest('.class-name-picker');
      if (picker) setClassNameOptions(picker, true, control.value);
      syncSlotDefaults(control.form);
    } else if (control.name === 'room') {
      activeEditor.slotRoomChanged = true;
    }
    return;
  }
  if (event.target.id !== 'task-search') return;
  query = event.target.value;
  const { value } = route();
  const now = new Date();
  const { tasks } = taskVisibility(data.tasks, now.getTime());
  document.querySelector('#task-results').innerHTML = taskResults({ ...data, tasks }, dateKey(now), Object.hasOwn(taskFilters, value) ? value : 'all', query);
});

window.addEventListener('hashchange', event => {
  const previous = new URL(event.oldURL).hash.slice(1).split('/')[0];
  const next = route().page;
  if (next !== 'tasks' || previous !== 'tasks') query = '';
  const focus = { ...document.activeElement?.dataset };
  setMenu(false);
  render();
  if (previous !== next) {
    window.scrollTo(0, 0);
    main.focus({ preventScroll: true });
  } else if (focus.action) {
    restoreFocus(focus);
  }
});

window.addEventListener('storage', event => {
  if (event.key !== storageKey && event.key !== null) return;
  try {
    data = repository.load();
    render();
  } catch {
    notify('保存データを読み込めませんでした。');
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && Date.now() >= refreshAt) render();
});

render();
