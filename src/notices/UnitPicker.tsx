import { useState } from 'react';
import { ArrowRight, Search, Plus, ListChecks } from 'lucide-react';
import { matchList, parse, review } from './v1/notice-bulk-model';
import { search, type Item } from './directory';

interface Props {
  items: Item[];
  initialId?: string;
  linkedId?: string;
  add: (items: Item[]) => void;
  manual: () => void;
}
interface Match {
  text: string;
  matches: Item[];
  selectedId: string;
}
export function UnitPicker({ items, initialId, linkedId, add, manual }: Props) {
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<string[]>(
    initialId && items.some((i) => i.unit.id === initialId) ? [initialId] : [],
  );
  const [paste, setPaste] = useState(false);
  const [input, setInput] = useState('');
  const [rows, setRows] = useState<Match[]>([]);
  const [error, setError] = useState('');
  const shown = search(items, query);
  const check = review(rows);
  const selected = paste ? check.selectedIds : chosen;
  const units = selected.map((id) => items.find((u) => u.unit.id === id)).filter(Boolean) as Item[];
  const outside = units.filter((item) => !shown.includes(item)).length;
  const ready = units.length > 0 && units.length === selected.length && (!paste || check.ready);
  return (
    <div className="ns-layout">
      <div className="hud-panel ns-box">
        <div className="ns-row">
          <h2>Choose units</h2>
          <button onClick={() => setPaste(!paste)}>
            <ListChecks />
            {paste ? 'Search units' : 'Paste list'}
          </button>
        </div>
        {paste ? (
          <>
            <label>
              One property or unit per line
              <textarea
                value={input}
                rows={5}
                onChange={(e) => {
                  setInput(e.target.value);
                  setRows([]);
                  setError('');
                }}
              />
            </label>
            <div className="ns-row">
              <button
                onClick={() => {
                  setInput('');
                  setRows([]);
                  setError('');
                }}
              >
                Reset list
              </button>
              <button
                onClick={() => {
                  try {
                    const lines = parse(input);
                    setError(lines.length ? '' : 'Paste an address first.');
                    setRows(matchList(lines, items));
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                Match list
              </button>
            </div>
            {error && <p role="alert">{error}</p>}
            {rows.map((row, i) => (
              <label key={i} className="ns-item">
                <span>
                  {i + 1}. {row.text}
                </span>
                <select
                  aria-label={'Match ' + row.text}
                  value={row.selectedId}
                  disabled={!row.matches.length}
                  onChange={(e) => {
                    setRows(rows.map((r, j) => (j === i ? { ...r, selectedId: e.target.value } : r)));
                  }}
                >
                  <option value="">
                    {row.matches.length ? 'Choose a unit' : 'No match · edit the pasted line'}
                  </option>
                  {row.matches.map((u) => (
                    <option key={u.unit.id} value={u.unit.id}>
                      {u.street} · {u.cityline}
                    </option>
                  ))}
                </select>
                {check.duplicateIds.includes(row.selectedId) && (
                  <small role="alert">Duplicate unit · change or remove this line</small>
                )}
              </label>
            ))}
          </>
        ) : (
          <>
            <div className="ns-search">
              <Search />
              <input
                type="search"
                aria-label="Search properties and units"
                placeholder="Street, city or unit code"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <div className="ns-row">
              <span>
                {shown.length} of {items.length} units
              </span>
              <button
                className="ns-link"
                disabled={!shown.length}
                onClick={() => setChosen([...new Set([...chosen, ...shown.map((u) => u.unit.id)])])}
              >
                Select matching
              </button>
            </div>
            <div className="ns-list">
              {!shown.length && (
                <p>No units found. Try another search or enter a mailing address manually.</p>
              )}
              {shown.map((u) => (
                <label key={u.unit.id} className="ns-unit">
                  <input
                    type="checkbox"
                    checked={chosen.includes(u.unit.id)}
                    onChange={(e) =>
                      setChosen(
                        e.target.checked ? [...chosen, u.unit.id] : chosen.filter((id) => id !== u.unit.id),
                      )
                    }
                  />
                  <span>
                    <strong>{u.street}</strong>
                    {linkedId === u.unit.id && <em> · Focus</em>}
                    <small>
                      {u.cityline} · {u.unit.unit_code}
                    </small>
                  </span>
                  <span className="ns-match">
                    {u.tenant || 'Name needed'}
                    <small>{u.source}</small>
                  </span>
                </label>
              ))}
            </div>
          </>
        )}
      </div>
      <div className="hud-panel ns-box">
        <div className="ns-row">
          <h2>{units.length} selected</h2>
          <button className="ns-link" onClick={() => (paste ? setRows([]) : setChosen([]))}>
            Clear
          </button>
        </div>
        {!paste && outside > 0 && <p>{outside} outside this search</p>}
        {paste && rows.length > 0 && (
          <p>
            {check.unresolved} unresolved · {check.duplicateIds.length} duplicates
          </p>
        )}
        {units.length ? (
          <ol className="ns-list">
            {units.map((u, i) => (
              <li key={u.unit.id}>
                {i + 1}. {u.street}
              </li>
            ))}
          </ol>
        ) : (
          <p>Select one or more units. Review the mailing lines and recorded balance for each draft.</p>
        )}
        <button className="ns-primary" disabled={!ready} onClick={() => add(units)}>
          Create drafts <ArrowRight />
        </button>
        <button onClick={manual}>
          <Plus />
          Manual notice
        </button>
        <small>Reusing a unit keeps your edited draft. Review all suggested names before use.</small>
      </div>
    </div>
  );
}
