import { addDays, dateKey, daysInMonth, weekdays } from './dates.js';
import { icon } from './icons.js';
import { classNames, defaultSlotColor, eventTypeColorOptions, eventTypeFor, itemColor, periodRulesFromTimes, slotColorOptions, unclassifiedEventType } from './store.js';
import { escapeHtml as e } from './views.js';

export const recordTypes = {
  task: { collection: 'tasks', label: '課題', fields: ['title', 'className', 'due', 'notes'] },
  event: { collection: 'events', label: '予定', fields: ['title', 'type', 'date', 'time', 'className', 'notes'] },
  slot: { collection: 'slots', label: '授業', fields: ['name', 'weekday', 'period', 'room', 'color'] },
};

const closeButton = `<button type="button" class="icon-button" data-action="close-editor" aria-label="閉じる">${icon('close', 20)}</button>`;

function field(label, markup) {
  return `<label class="field"><span>${label}</span>${markup}</label>`;
}

function input(name, label, value, { required = false, type = 'text', max = 100, min = 0 } = {}) {
  const limits = {
    date: ' min="1900-01-01" max="9999-12-31"', text: ` maxlength="${max}"`,
    number: ` min="${min}" max="${max}" step="1" inputmode="numeric"`,
  };
  const limit = limits[type] || '';
  return field(label, `<input name="${name}" type="${type}"${limit} value="${e(value)}"${required ? ' required' : ''}>`);
}

function select(name, label, options, value, required = false) {
  return field(label, `<span class="select-wrap"><select name="${name}"${required ? ' required' : ''}>${options.map(([key, text]) => `<option value="${e(key)}"${String(key) === String(value) ? ' selected' : ''}>${e(text)}</option>`).join('')}</select>${icon('chevronDown', 17)}</span>`);
}

function notes(value) {
  return field('メモ（任意）', `<textarea name="notes" rows="3" maxlength="1000">${e(value)}</textarea>`);
}

function taskDueField(due, now) {
  const [year, month, day] = (due ?? '').split('-');
  const number = { type: 'number', required: true };
  const choices = [['今日', 0], ['明日', 1], ['1週間後', 7]].map(([label, days]) => {
    const date = dateKey(addDays(now, days));
    return `<button type="button" class="button secondary" data-action="set-task-due" data-date="${date}" aria-pressed="${date === due}">${label}</button>`;
  });
  return `<fieldset class="task-due-field" aria-describedby="task-due-hint">
    <legend>提出期限</legend>
    <div class="task-due-parts">
      ${input('dueYear', '年', year, { ...number, min: 1900, max: 9999 })}
      ${input('dueMonth', '月', month, { ...number, min: 1, max: 12 })}
      ${input('dueDay', '日', day, { ...number, min: 1, max: daysInMonth(Number(year), Number(month)) || 31 })}
    </div>
    <p id="task-due-hint" class="task-due-hint">欄を選んでスクロールすると変更できます。</p>
    <div class="task-due-options" role="group" aria-label="提出期限のショートカット">${choices.join('')}</div>
    <details class="task-due-calendar">
      <summary>カレンダーで選ぶ</summary>
      ${input('due', 'カレンダーの日付', due, { type: 'date' })}
    </details>
  </fieldset>`;
}

export function colorChoice(color, name, checked = false) {
  return `<label class="color-option" style="--swatch-color:${color}">
    <input type="radio" name="color" value="${color}"${checked ? ' checked' : ''} aria-label="${e(name)}">
  </label>`;
}

function colorField(options, chosen, scope, note = '') {
  return `<fieldset class="color-field">
    <legend>表示色</legend>
    <div class="color-options">${options.map(([color, name]) => colorChoice(color, name, color === chosen)).join('')}</div>
    ${note ? `<p class="color-note">${note}</p>` : ''}
    <details class="color-add">
      <summary>色を追加</summary>
      <div class="item-color-field">
        ${input(`${scope}CustomColor`, '追加する色', chosen, { type: 'color' })}
        <button type="button" class="button secondary" data-action="add-${scope}-color">追加して選択</button>
      </div>
      <p class="form-error" id="${scope}-color-error" role="alert" hidden></p>
    </details>
  </fieldset>`;
}

const eventTypeBackButton = '<button type="button" class="button secondary" data-action="back-event-type">戻る</button>';

export function eventTypeLabel({ name, color }) {
  return `<span class="event-type-dot" style="--event-type-color:${itemColor(color)}" aria-hidden="true"></span><span class="event-type-name">${e(name)}</span>`;
}

function eventTypeField(typeId, types) {
  const type = eventTypeFor(types, typeId);
  return `<div class="field">
    <span id="event-type-label">予定の種類</span>
    <input type="hidden" name="type" value="${e(type.id)}" hidden>
    <button type="button" class="event-type-trigger" data-action="open-event-types" aria-labelledby="event-type-label event-type-value event-type-change">
      <span id="event-type-value" class="event-type-value">${eventTypeLabel(type)}</span>
      <span id="event-type-change" class="event-type-change">選択・追加</span>
    </button>
  </div>`;
}

export function eventTypeListView(types, selectedId, editing) {
  const current = eventTypeFor(types, selectedId);
  const options = editing ? types : [...types, unclassifiedEventType];
  const rows = options.map(type => {
    const selected = type.id === current.id;
    const attributes = editing
      ? `data-action="configure-event-type" aria-label="${e(type.name)}を編集"`
      : `data-action="choose-event-type" aria-pressed="${selected}"`;
    return `<li><button type="button" class="event-type-row" data-id="${e(type.id)}" ${attributes}>
      ${eventTypeLabel(type)}${!editing && selected ? icon('check', 19) : ''}
    </button></li>`;
  }).join('');
  return `<div class="dialog-head event-type-head">
    ${eventTypeBackButton}
    <h2 id="event-type-title" tabindex="-1">予定の種類${editing ? 'を編集' : ''}</h2>
    ${!editing && types.length ? '<button type="button" class="button secondary" data-action="manage-event-types">編集</button>' : ''}
  </div>
  <div class="event-type-body">
    ${editing ? '<p class="event-type-help">編集する種類を選んでください。</p>' : ''}
    <ul class="event-type-list" role="list">${rows}</ul>
    ${editing ? '' : '<button type="button" class="button secondary event-type-add" data-action="add-event-type">予定の種類を追加</button>'}
  </div>`;
}

export function eventTypeFormView(type, data) {
  const chosen = type?.color || defaultSlotColor;
  const inUse = type && data.events.some(event => event.type === type.id);
  return `<div class="dialog-head event-type-head">
    ${eventTypeBackButton}
    <h2 id="event-type-title">予定の種類を${type ? '編集' : '追加'}</h2>
  </div>
  <form id="event-type-form" class="record-form" data-type-id="${e(type?.id)}">
    ${input('eventTypeName', '種類の名前', type?.name, { max: 24 })}
    ${colorField(eventTypeColorOptions(data), chosen, 'event-type')}
    <p class="form-error" id="event-type-error" role="alert" hidden></p>
    ${inUse ? '<p class="event-type-help">削除すると、この種類の予定は未分類になります。</p>' : ''}
    <div class="dialog-actions">${type ? '<button type="button" class="button danger-link" data-action="delete-event-type">種類を削除</button>' : ''}<div class="dialog-submit">
      <button type="submit" class="button primary">${type ? '種類を保存' : '種類を登録'}</button>
    </div></div>
  </form>`;
}

function slotNameField(record, names) {
  if (record.id || !names.length) return input('name', '授業名', record.name, { required: true });
  return `<div class="field class-name-picker">
    <label for="slot-name">授業名</label>
    <div class="class-name-control">
      <input id="slot-name" name="name" type="text" maxlength="100" autocomplete="off" placeholder="入力または候補から選択" required>
      <button type="button" class="icon-button" data-action="toggle-class-names" aria-label="登録済みの授業名の候補" aria-expanded="false" aria-controls="class-name-options">${icon('chevronDown', 17)}</button>
      <ul id="class-name-options" class="class-name-options" aria-label="登録済みの授業名" hidden>
        ${names.map(name => `<li><button type="button" data-action="choose-class-name" data-name="${e(name)}">${e(name)}</button></li>`).join('')}
      </ul>
    </div>
  </div>`;
}

function fields(kind, record, data, now) {
  const { slots, settings } = data;
  const names = classNames(slots);
  const nameOptions = names.map(name => [name, name]);
  if (kind === 'slot') {
    const days = [1, 2, 3, 4, 5, 6, 0].map(day => [day, `${weekdays[day]}曜日`]);
    const periods = settings.periodTimes.map(([start, end], index) => [index + 1, `${index + 1}限　${start}–${end}`]);
    return `${slotNameField(record, names)}
      <div class="field-pair">
        ${select('weekday', '曜日', days, record.weekday)}
        ${select('period', '時限', periods, record.period)}
      </div>
      ${input('room', '教室（任意）', record.room)}
      ${colorField(slotColorOptions(data), itemColor(record.color) || defaultSlotColor, 'slot', '色を変更して保存すると、同じ名前の授業にも反映されます。')}`;
  }
  const options = [['', '指定なし'], ...nameOptions];
  if (record.className && !names.includes(record.className)) options.push([record.className, `${record.className}（時間割に未登録）`]);
  const classSelect = select('className', '授業（任意）', options, record.className || '');
  if (kind === 'task') return `${input('title', '課題名', record.title, { required: true })}${classSelect}
    ${taskDueField(record.due, now)}${notes(record.notes)}
    ${record.id ? `<label class="setting-check"><input type="checkbox" name="done"${record.done ? ' checked' : ''}><span>完了済みにする</span></label>` : ''}`;
  return `${input('title', '予定名', record.title, { required: true })}
    ${eventTypeField(record.type, data.eventTypes)}
    <div class="field-pair">
      ${input('date', '日付', record.date, { required: true, type: 'date' })}
      ${input('time', '開始時刻（任意）', record.time, { type: 'time' })}
    </div>${classSelect}${notes(record.notes)}`;
}

export function editorView(kind, record, data, now = new Date()) {
  const label = recordTypes[kind].label;
  const action = record.id ? '編集' : '追加';
  const deleteAction = kind === 'task' ? 'delete-record' : 'ask-delete';
  return `<div id="editor-fields"><div class="dialog-head"><h2 id="dialog-title">${label}を${action}</h2>${closeButton}</div><form id="record-form" class="record-form">${fields(kind, record, data, now)}<p class="form-error" id="form-error" role="alert" hidden></p><div class="dialog-actions">${record.id ? `<button type="button" class="button danger-link" data-action="${deleteAction}">${icon('trash', 17)}削除</button>` : ''}<div class="dialog-submit"><button type="button" class="button secondary" data-action="close-editor">キャンセル</button><button type="submit" class="button primary">${record.id ? '保存する' : `${label}を追加`}</button></div></div></form></div>
    ${kind === 'event' ? '<div id="event-type-screen" hidden></div>' : ''}
    ${record.id && kind !== 'task' ? deleteConfirmation(kind, record) : ''}`;
}

function deleteConfirmation(kind, record) {
  const label = recordTypes[kind].label;
  return `<section id="delete-confirm" hidden>
    <div class="dialog-head"><h2 id="delete-title">${label}を削除しますか？</h2>${closeButton}</div>
    <div class="record-form">
      <p class="delete-note">「${e(record.title || record.name || label)}」を削除します。</p>
      <p class="form-error" id="delete-error" role="alert" hidden></p>
      <div class="dialog-actions"><div class="dialog-submit">
        <button type="button" class="button secondary" data-action="back-delete">戻る</button>
        <button type="button" class="button danger" data-action="delete-record">削除する</button>
      </div></div>
    </div>
  </section>`;
}

export function periodEditorView(settings) {
  const rules = settings.periodRules || periodRulesFromTimes(settings.periodTimes);
  const minuteField = { required: true, type: 'number', max: 1439 };
  const lunchOptions = settings.periodTimes.slice(1).map((_, index) => [index + 1, `${index + 1}限の後`]);
  return `<div class="dialog-head"><h2 id="dialog-title">時限の時刻を変更</h2>${closeButton}</div>
    <form id="period-form" class="record-form period-form">
      <div class="field-pair">
        ${input('start', '1限の開始時刻', rules.start, { required: true, type: 'time' })}
        ${input('duration', '授業時間（分）', rules.duration, { ...minuteField, min: 1 })}
      </div>
      <div class="field-pair">
        ${input('breakMinutes', '休み時間（分）', rules.breakMinutes, minuteField)}
        ${input('lunchMinutes', '昼休み（分）', rules.lunchMinutes, minuteField)}
      </div>
      ${select('lunchAfter', '昼休みの位置', lunchOptions, rules.lunchAfter, true)}
      <p class="form-error" id="form-error" role="alert" hidden></p>
      <div class="dialog-actions"><div class="dialog-submit">
        <button type="button" class="button secondary" data-action="close-editor">キャンセル</button>
        <button type="submit" class="button primary">時刻を保存</button>
      </div></div>
    </form>`;
}
