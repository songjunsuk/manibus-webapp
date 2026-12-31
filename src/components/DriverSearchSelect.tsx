import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  formatDriverLabel,
  normalizeSearchText,
  searchDrivers,
  type DriverSearchEntry,
} from '../lib/driverSearch';

/**
 * 관리자 · 기사 검색 선택 칸 (2026-12-31 추가)
 * - 150명 드롭다운 대신 한 줄 검색창에 이름·초성·노선·차량번호를 직접 입력해 바로 찾는다.
 * - 일치하는 기사를 최대 8명까지 버튼 목록으로 보여 주고, 탭하면 즉시 선택된다.
 * - 선택되면 '송준석 · 9500번 · 4559호' + 작은 [변경] [×] 버튼만 남는다.
 * - 정확히 1명만 남았을 때 Enter 를 누르면 선택된다. (폼 밖으로 Enter 가 새지 않게 항상 막는다)
 */
export function DriverSearchSelect({
  id,
  drivers,
  value,
  placeholder = '기사 이름 · 노선 · 차량번호 검색',
  onChange,
}: {
  id: string;
  drivers: DriverSearchEntry[];
  value: string;
  placeholder?: string;
  onChange: (driverId: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectable = useMemo(() => drivers.filter((d) => Boolean(d.id)), [drivers]);
  const selected = selectable.find((d) => d.id === value);
  const showPicked = Boolean(selected) && !editing;
  const { matches, total } = useMemo(
    () => searchDrivers(selectable, query, 8),
    [selectable, query],
  );

  useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  // 선택이 바뀌면(발송 후 초기화 포함) 검색어를 비운다.
  useEffect(() => {
    setQuery('');
  }, [value]);

  const pick = (driver: DriverSearchEntry) => {
    onChange(driver.id);
    setQuery('');
    setEditing(false);
  };

  const startEdit = () => {
    setQuery('');
    setEditing(true);
  };

  const clear = () => {
    onChange('');
    setQuery('');
    setEditing(true);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (matches.length === 1) pick(matches[0]);
      return;
    }
    if (event.key === 'Escape') {
      setQuery('');
      if (selected) setEditing(false);
      inputRef.current?.blur();
    }
  };

  if (showPicked && selected) {
    return (
      <div className="driver-picked">
        <span className="driver-picked-text">{formatDriverLabel(selected)}</span>
        <button type="button" id={id} className="driver-picked-btn" onClick={startEdit}>
          변경
        </button>
        <button
          type="button"
          className="driver-picked-clear"
          aria-label="기사 선택 해제"
          onClick={clear}
        >
          ×
        </button>
      </div>
    );
  }

  const hasQuery = normalizeSearchText(query).length > 0;
  const listId = `${id}-list`;

  return (
    <div className="driver-search">
      <input
        ref={inputRef}
        id={id}
        className="field driver-search-input"
        type="text"
        inputMode="text"
        lang="ko"
        placeholder={placeholder}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={handleKeyDown}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        enterKeyHint="search"
        role="combobox"
        aria-expanded={hasQuery && matches.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
      />
      {hasQuery && (
        <div className="driver-search-panel" id={listId} role="listbox" aria-label="검색된 기사">
          {matches.length === 0 ? (
            <p className="driver-search-empty">일치하는 기사가 없어요. 이름 · 노선 · 차량번호로 다시 검색해 보세요.</p>
          ) : (
            <>
              {matches.map((driver) => (
                <button
                  key={driver.id}
                  type="button"
                  role="option"
                  aria-selected={driver.id === value}
                  className={`driver-search-option${driver.id === value ? ' current' : ''}`}
                  onClick={() => pick(driver)}
                >
                  <span className="driver-search-option-name">{driver.name}</span>
                  <span className="driver-search-option-meta">
                    {[driver.route, driver.fixed_car].filter(Boolean).join(' · ')}
                  </span>
                </button>
              ))}
              {total > matches.length && (
                <p className="driver-search-more">
                  {total}명 중 {matches.length}명만 보여요 · 더 입력해 주세요
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
