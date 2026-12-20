import { useState } from 'react'
import { ModalOverlay, useSheet } from './Modal'

function FilterList({ title, options, selected, onPick, onClear, group }) {
  const { requestClose, titleId, dragHandlers } = useSheet()
  const [query, setQuery] = useState('')
  const search = query.trim().toLocaleLowerCase()
  const visible = search ? options.filter(item => !item.separator && item.label.toLocaleLowerCase().includes(search)) : options
  const multiple = Array.isArray(selected)
  return <>
    <div className="filter-sheet-head" {...dragHandlers}>
      <span>{multiple && selected.length > 0 && onClear &&
        <button type="button" onClick={onClear}>Сбросить</button>}</span>
      <strong id={titleId}>{title}</strong>
      <button type="button" onClick={() => requestClose()}>{multiple ? 'Готово' : 'Отмена'}</button>
    </div>
    {options.length > 12 && <input type="search" onKeyDown={event => {
        if (event.key === 'Enter') event.preventDefault()
      }} className="choice-search" aria-label="Поиск по списку"
      placeholder="Поиск по списку" value={query} onChange={event => setQuery(event.target.value)} />}
    {!visible.length && <p className="choice-empty">Нет совпадений</p>}
    <div className="filter-sheet-list" role={multiple ? 'group' : 'radiogroup'} aria-labelledby={titleId}>
      {visible.map((item, index) => {
        if (item.separator) return <hr key={index} />
        const value = multiple ? item.key : item.value
        const checked = multiple ? selected.includes(value) : selected === value
        return <button type="button" key={value + ":" + index} role={multiple ? 'checkbox' : 'radio'}
          aria-checked={checked} disabled={item.disabled}
          className={group && index && index % group === 0 ? 'filter-break' : ''}
          onClick={() => {
            if (multiple || !checked) onPick(value)
            if (!multiple) requestClose()
          }}>
          {item.label}
          {checked && <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12l5 5L20 6"/></svg>}
        </button>
      })}
    </div>
  </>
}

export default function FilterSheet({ onClose, ...props }) {
  return (
    <ModalOverlay onClose={onClose} panelClassName="mobile-filter-sheet"
      panelStyle={{ margin: 'auto auto 0', maxHeight: '85dvh' }}
      bodyStyle={{ padding: '4px 14px calc(16px + env(safe-area-inset-bottom))' }}>
      <FilterList {...props} />
    </ModalOverlay>
  )
}
