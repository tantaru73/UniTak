import { dateKey, dateLabel, monthCells, monthLabel, weekdays } from './dates.js';
import { calendarEntries, itemColor } from './store.js';
import { icon } from './icons.js';

export function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

const e = escapeHtml;
const taskTag = label => `<span class="tag tone-blue">${label}</span>`;

function itemAppearance(color, baseClass) {
  const value = itemColor(color);
  return value ? ` class="${baseClass} has-item-color" style="--item-color:${value}"` : ` class="${baseClass}"`;
}

function button(label, action, kind = 'primary') {
  return `<button type="button" class="button ${kind}" data-action="${action}">${e(label)}</button>`;
}

function eventTypeTag(name, color) {
  return `<span${itemAppearance(color, 'tag')}>${e(name)}</span>`;
}

function agenda(entries) {
  if (!entries.length) return '<p class="empty">この日の課題や予定はありません。</p>';
  return `<ul class="agenda">${entries.map(entry => {
    const details = [entry.time, entry.className, entry.done ? '完了' : ''].filter(Boolean).map(e).join(' ・ ');
    const label = entry.kind === 'task' ? taskTag('課題') : eventTypeTag(entry.typeName, entry.typeColor);
    return `<li>
      <button type="button" class="agenda-row" data-action="edit-${entry.kind}" data-id="${e(entry.id)}">
        <span class="agenda-title"><strong>${e(entry.title)}</strong>${details ? `<small>${details}</small>` : ''}</span>
        ${label}
      </button>
    </li>`;
  }).join('')}</ul>`;
}

export function calendarDayDetails(selected, entries) {
  return `<div class="card-heading"><h2>${dateLabel(selected)}</h2></div>${agenda(entries)}
    <div class="selected-actions">${button('この日に予定を追加', 'new-event', 'secondary')}</div>`;
}

function calendarDay(date, month, selected, today, entries) {
  const key = dateKey(date);
  const label = dateLabel(key);
  const preview = entries.slice(0, 2).map(entry => `<span${itemAppearance(entry.typeColor, 'day-entry tone-blue')}><i></i><span>${e(entry.title)}</span></span>`).join('');
  return `<button type="button" class="calendar-day${key === today ? ' today' : ''}${key === selected ? ' selected' : ''}${date.getMonth() !== month.getMonth() ? ' muted' : ''}"
    data-action="select-day" data-date="${key}" aria-pressed="${key === selected}" aria-controls="selected-day" aria-label="${label}、${entries.length}件"${key === today ? ' aria-current="date"' : ''}>
    <span class="day-number">${date.getDate()}</span>
    <span class="day-entries">${preview}${entries.length > 2 ? `<small>ほか${entries.length - 2}件</small>` : ''}</span>
  </button>`;
}

export function calendarPage(data, month, selected, today) {
  const byDate = new Map();
  const entries = calendarEntries(data);
  for (const entry of entries) {
    if (!byDate.has(entry.date)) byDate.set(entry.date, []);
    byDate.get(entry.date).push(entry);
  }
  const header = weekdays.map(label => `<div class="calendar-weekday">${label}</div>`).join('');
  const days = monthCells(month).map(date => calendarDay(date, month, selected, today, byDate.get(dateKey(date)) || [])).join('');
  return `<h1 class="sr-only">カレンダー</h1>
    <div class="calendar-layout">
      <section class="card">
        <div class="calendar-toolbar">
          <div class="month-controls">
            <button type="button" class="icon-button" data-action="prior-month" aria-label="前の月">${icon('chevronLeft', 19)}</button>
            <h2>${monthLabel(month)}</h2>
            <button type="button" class="icon-button" data-action="next-month" aria-label="次の月">${icon('chevronRight', 19)}</button>
          </div>
          ${button('今日', 'today', 'secondary')}
        </div>
        <div class="calendar-grid">${header}${days}</div>
      </section>
      <section class="card" id="selected-day">${calendarDayDetails(selected, byDate.get(selected) || [])}</section>
    </div>
    <div class="calendar-legend">${data.tasks.length ? taskTag('課題の締切') : ''}${data.eventTypes.map(({ name, color }) => eventTypeTag(name, color)).join('')}</div>`;
}

function timetableCell(slot, day, period) {
  const position = `${weekdays[day]}曜${period}限`;
  if (!slot) return `<td><button type="button" class="slot empty-slot" data-action="new-slot"
    data-day="${day}" data-period="${period}" aria-label="${position}に授業を追加">${icon('plus', 17)}</button></td>`;

  const roomLabel = slot.room ? `、教室 ${e(slot.room)}` : '';
  return `<td><button${itemAppearance(slot.color, 'slot schedule-entry')} type="button" data-action="edit-slot" data-id="${e(slot.id)}"
    aria-label="${position}の${e(slot.name)}を編集${roomLabel}">
    <strong>${e(slot.name)}</strong>
    ${slot.room ? `<small>${e(slot.room)}</small>` : ''}
  </button></td>`;
}

export function timetablePage(data, now) {
  const shownDays = data.settings.weekends ? [1, 2, 3, 4, 5, 6, 0] : [1, 2, 3, 4, 5];
  const slots = new Map(data.slots.map(slot => [`${slot.weekday}-${slot.period}`, slot]));
  const actions = `<div class="timetable-actions">${button('時限の時刻を変更', 'edit-period-times', 'secondary')}${button('授業を追加', 'new-slot')}</div>`;
  const today = now.getDay();
  const columns = shownDays.map(day => `<th scope="col"${day === today ? ' class="today-column"' : ''}>${weekdays[day]}曜日${day === today ? '<small>今日</small>' : ''}</th>`).join('');
  const rows = data.settings.periodTimes.map(([start, end], index) => {
    const period = index + 1;
    const cells = shownDays.map(day => timetableCell(slots.get(`${day}-${period}`), day, period)).join('');
    return `<tr><th scope="row"><strong>${period}限</strong><small>${start}<br>${end}</small></th>${cells}</tr>`;
  }).join('');
  return `<h1 class="sr-only">時間割</h1>
    <section class="card">
      <div class="timetable-toolbar">${actions}<label class="setting-check"><input id="timetable-weekends" type="checkbox"${data.settings.weekends ? ' checked' : ''}>土日を表示</label></div>
      <section class="timetable-scroll" tabindex="0" aria-label="週間時間割">
        <table class="timetable" style="--day-count: ${shownDays.length}">
          <thead><tr><th scope="col">時限</th>${columns}</tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </section>
    </section>`;
}
