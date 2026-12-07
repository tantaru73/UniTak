export const weekdays = ['日', '月', '火', '水', '木', '金', '土'];

export function dateKey(date = new Date()) {
  const parts = [date.getFullYear(), date.getMonth() + 1, date.getDate()];
  return parts.map((part, index) => String(part).padStart(index === 0 ? 4 : 2, '0')).join('-');
}

export function fromKey(key) {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function addDays(date, amount) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + amount);
}

export function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

export function weekStart(date) {
  return addDays(date, -((date.getDay() + 6) % 7));
}

export function dayDifference(key, today) {
  const days = value => {
    const [year, month, day] = value.split('-').map(Number);
    return Date.UTC(year, month - 1, day) / 86400000;
  };
  return days(key) - days(today);
}

export function dateLabel(key, { year = false, weekday = true } = {}) {
  const date = fromKey(key);
  const prefix = year ? `${date.getFullYear()}年` : '';
  return `${prefix}${date.getMonth() + 1}月${date.getDate()}日${weekday ? `（${weekdays[date.getDay()]}）` : ''}`;
}

export function monthLabel(date) {
  return `${date.getFullYear()}年${date.getMonth() + 1}月`;
}

export function monthCells(month, compact = false) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const start = weekStart(first);
  const offset = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const length = compact ? Math.ceil((offset + daysInMonth) / 7) * 7 : 42;
  return Array.from({ length }, (_, index) => addDays(start, index));
}
