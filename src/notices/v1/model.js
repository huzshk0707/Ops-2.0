// Oaktown-ops v0.5.6 (d1c01a3) · see docs/NOTICES-PARITY.md
  function cents(value) {
    const text = String(value).trim();
    if (!/^\d{1,8}(\.\d{1,2})?$/.test(text)) return null;
    const [whole, fraction = ''] = text.split('.');
    return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  }
  function money(value) {
    return value === null ? '—' : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value / 100);
  }
  function validDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value + 'T12:00:00Z');
    return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
  }
  function displayDate(value) {
    if (!validDate(value)) return 'Date needed';
    const [year, month, day] = value.split('-');
    return month + '/' + day + '/' + year;
  }
  function today() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
export { money, cents, validDate, displayDate, today };
